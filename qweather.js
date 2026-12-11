/* qweather.js
 *
 * Asynchronous QWeather API client for GNOME Shell (libsoup3).
 * Uses v7 weather (now, 24h, 7d, indices) + geo v2 + v1 airquality & weatheralert.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

const QWEATHER_API_VERSION = '/v7';
const QWEATHER_GEO_VERSION = '/geo/v2';

/**
 * Decompress GZip bytes using Gio.ZlibDecompressor as a fallback when needed.
 * @param {GLib.Bytes} bytes
 * @returns {Uint8Array}
 */
function decompressGzip(bytes) {
    const stream = Gio.MemoryInputStream.new_from_bytes(bytes);
    const decompressor = new Gio.ZlibDecompressor({format: Gio.ZlibCompressorFormat.GZIP});
    const converterStream = new Gio.ConverterInputStream({
        base_stream: stream,
        converter: decompressor,
    });

    const chunks = [];
    let totalSize = 0;
    while (true) {
        const buf = converterStream.read_bytes(4096, null);
        const bufData = buf.get_data();
        if (!bufData || bufData.length === 0)
            break;
        chunks.push(bufData);
        totalSize += bufData.length;
    }

    const out = new Uint8Array(totalSize);
    let offset = 0;
    for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.length;
    }
    return out;
}

/**
 * Normalize raw QWeather alert records into a concise sorted list.
 * @param {object|null} json
 * @returns {Array<object>}
 */
function normalizeAlerts(json) {
    if (!json || json.zeroResult || !Array.isArray(json.alerts))
        return [];

    const active = json.alerts.filter(a => a && a.messageType?.code !== 'cancel');
    // Prioritize official color-coded meteorological alerts first
    active.sort((a, b) => {
        const aHasColor = a?.color?.code ? 1 : 0;
        const bHasColor = b?.color?.code ? 1 : 0;
        return bHasColor - aHasColor;
    });

    return active.map(a => ({
        id: a.id || '',
        headline: a.headline || a.eventType?.name || '气象预警',
        eventName: a.eventType?.name || '气象预警',
        description: a.description || a.instruction || '',
        senderName: a.senderName || '',
        color: a.color || null,
    }));
}

/**
 * Normalize QWeather /airquality/v1/current response.
 * @param {object|null} json
 * @returns {object|null}
 */
function normalizeAirQuality(json) {
    if (!json || !Array.isArray(json.indexes) || json.indexes.length === 0)
        return null;

    const idx = json.indexes.find(i => i.code === 'cn-mee') || json.indexes[0];
    if (!idx || (idx.aqi === undefined && !idx.aqiDisplay))
        return null;

    return {
        aqi: idx.aqi ?? Number.parseInt(idx.aqiDisplay, 10),
        aqiDisplay: String(idx.aqiDisplay ?? idx.aqi ?? '--'),
        category: idx.category || '--',
        level: idx.level || '',
        color: idx.color || null,
        primaryPollutant: idx.primaryPollutant?.name || idx.primaryPollutant?.code || '',
    };
}

export class QWeatherClient {
    constructor() {
        this._session = new Soup.Session({timeout: 20});
        this._cancellable = new Gio.Cancellable();
    }

    destroy() {
        if (this._cancellable) {
            this._cancellable.cancel();
            this._cancellable = null;
        }
        if (this._session) {
            this._session.abort();
            this._session = null;
        }
    }

    /**
     * Perform an async HTTP GET and parse the JSON body.
     * @param {string} url
     * @param {string} [apiKey]
     * @returns {Promise<object>}
     */
    httpGetJson(url, apiKey = '') {
        return new Promise((resolve, reject) => {
            if (!this._session) {
                reject(new Error('HTTP 会话已关闭'));
                return;
            }

            const message = Soup.Message.new('GET', url);
            if (!message) {
                reject(new Error('无效的请求地址'));
                return;
            }

            if (apiKey)
                message.get_request_headers().append('X-QW-Api-Key', apiKey);

            this._session.send_and_read_async(
                message,
                GLib.PRIORITY_DEFAULT,
                this._cancellable,
                (session, result) => {
                    try {
                        const bytes = session.send_and_read_finish(result);
                        const status = message.get_status();
                        if (status < 200 || status >= 300) {
                            reject(new Error(`HTTP ${status}`));
                            return;
                        }
                        if (!bytes) {
                            reject(new Error('响应为空'));
                            return;
                        }

                        let raw = bytes.get_data();
                        if (!raw || raw.length === 0) {
                            reject(new Error('响应数据为空'));
                            return;
                        }

                        const isGzipMagic = raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b;
                        if (isGzipMagic)
                            raw = decompressGzip(bytes);

                        const text = new TextDecoder('utf-8').decode(raw);
                        if (!text || text.trim() === '') {
                            reject(new Error('响应内容为空'));
                            return;
                        }

                        resolve(JSON.parse(text));
                    } catch (e) {
                        reject(e);
                    }
                }
            );
        });
    }

    /**
     * Search cities via QWeather GeoAPI v2.
     * @param {string} apiHost
     * @param {string} apiKey
     * @param {string} query
     * @param {boolean} [rangeCn=false]
     * @returns {Promise<Array<object>>}
     */
    async lookupCity(apiHost, apiKey, query, rangeCn = false) {
        const rangePart = rangeCn ? '&range=cn' : '';
        const url = `https://${apiHost}${QWEATHER_GEO_VERSION}/city/lookup?location=${encodeURIComponent(query)}&lang=zh${rangePart}`;
        const json = await this.httpGetJson(url, apiKey);
        if (json.code === '200' && Array.isArray(json.location))
            return json.location;
        throw new Error(`城市查询失败 (${json.code || 'unknown'})`);
    }

    /**
     * Resolve current location { id, name, lat, lon } from GSettings or IP fallback.
     * @param {Gio.Settings} settings
     * @param {string} apiHost
     * @param {string} apiKey
     * @returns {Promise<{id: string, name: string, lat: string, lon: string}>}
     */
    async resolveLocation(settings, apiHost, apiKey) {
        const cityId = settings.get_string('city-id').trim();
        const cityName = settings.get_string('city-name').trim();
        const cityLat = settings.get_string('city-lat').trim();
        const cityLon = settings.get_string('city-lon').trim();

        if (cityId && cityLat && cityLon) {
            return {
                id: cityId,
                name: cityName || cityId,
                lat: cityLat,
                lon: cityLon,
            };
        }

        if (cityId) {
            try {
                const results = await this.lookupCity(apiHost, apiKey, cityId, false);
                if (results.length > 0) {
                    const loc = results[0];
                    const name = cityName || loc.name || cityId;
                    if (loc.lat && loc.lon) {
                        settings.set_string('city-lat', String(loc.lat));
                        settings.set_string('city-lon', String(loc.lon));
                    }
                    if (!cityName && loc.name)
                        settings.set_string('city-name', loc.name);
                    return {
                        id: cityId,
                        name,
                        lat: String(loc.lat || ''),
                        lon: String(loc.lon || ''),
                    };
                }
            } catch (e) {
                console.warn(`[Weather CN] Geo backfill failed for ${cityId}: ${e.message}`);
            }
            return {id: cityId, name: cityName || cityId, lat: '', lon: ''};
        }

        let query = cityName;
        if (!query) {
            try {
                const ipJson = await this.httpGetJson('http://ip-api.com/json/?lang=zh-CN&fields=status,city');
                if (ipJson.status === 'success' && ipJson.city)
                    query = ipJson.city;
            } catch (e) {
                console.warn(`[Weather CN] IP lookup failed: ${e.message}`);
            }
        }

        const results = await this.lookupCity(apiHost, apiKey, query || 'beijing', false);
        if (results.length === 0)
            throw new Error('未能定位到有效城市');

        const loc = results[0];
        settings.set_string('city-id', String(loc.id));
        settings.set_string('city-name', String(loc.name));
        if (loc.lat && loc.lon) {
            settings.set_string('city-lat', String(loc.lat));
            settings.set_string('city-lon', String(loc.lon));
        }

        return {
            id: String(loc.id),
            name: String(loc.name),
            lat: String(loc.lat || ''),
            lon: String(loc.lon || ''),
        };
    }

    /**
     * Fetch the full weather bundle concurrently.
     * @param {Gio.Settings} settings
     * @returns {Promise<object>}
     */
    async fetchBundle(settings) {
        const apiKey = settings.get_string('api-key').trim();
        const apiHost = settings.get_string('api-host').trim();
        if (!apiKey)
            throw new Error('MISSING_API_KEY');
        if (!apiHost)
            throw new Error('MISSING_API_HOST');

        const location = await this.resolveLocation(settings, apiHost, apiKey);
        const base = `https://${apiHost}${QWEATHER_API_VERSION}`;

        const nowPromise = this.httpGetJson(`${base}/weather/now?location=${location.id}&lang=zh`, apiKey);
        const hourlyPromise = this.httpGetJson(`${base}/weather/24h?location=${location.id}&lang=zh`, apiKey);
        const dailyPromise = this.httpGetJson(`${base}/weather/7d?location=${location.id}&lang=zh`, apiKey);
        const indicesPromise = this.httpGetJson(`${base}/indices/1d?type=1,3,5&location=${location.id}&lang=zh`, apiKey);

        const hasCoords = location.lat !== '' && location.lon !== '' &&
            Number.isFinite(Number(location.lat)) && Number.isFinite(Number(location.lon));
        const lat2 = hasCoords ? Number(location.lat).toFixed(2) : '';
        const lon2 = hasCoords ? Number(location.lon).toFixed(2) : '';

        const airPromise = hasCoords
            ? this.httpGetJson(`https://${apiHost}/airquality/v1/current/${lat2}/${lon2}?lang=zh`, apiKey)
            : Promise.resolve(null);
        const alertsPromise = hasCoords
            ? this.httpGetJson(`https://${apiHost}/weatheralert/v1/current/${lat2}/${lon2}?lang=zh`, apiKey)
            : Promise.resolve(null);

        const [nowRes, hourlyRes, dailyRes, indicesRes, airRes, alertsRes] = await Promise.allSettled([
            nowPromise,
            hourlyPromise,
            dailyPromise,
            indicesPromise,
            airPromise,
            alertsPromise,
        ]);

        if (nowRes.status !== 'fulfilled')
            throw nowRes.reason || new Error('实时天气请求失败');

        const nowJson = nowRes.value;
        if (nowJson.code !== '200' || !nowJson.now)
            throw new Error(`获取天气失败 (${nowJson.code || 'unknown'})`);

        const hourly = (hourlyRes.status === 'fulfilled' && hourlyRes.value?.code === '200')
            ? (hourlyRes.value.hourly || [])
            : [];
        const daily = (dailyRes.status === 'fulfilled' && dailyRes.value?.code === '200')
            ? (dailyRes.value.daily || [])
            : [];
        const indices = (indicesRes.status === 'fulfilled' && indicesRes.value?.code === '200')
            ? (indicesRes.value.daily || [])
            : [];
        const air = (airRes.status === 'fulfilled') ? normalizeAirQuality(airRes.value) : null;
        const alerts = (alertsRes.status === 'fulfilled') ? normalizeAlerts(alertsRes.value) : [];

        return {
            location,
            now: nowJson.now,
            updateTime: nowJson.updateTime || nowJson.now.obsTime || '',
            hourly,
            daily,
            indices,
            air,
            alerts,
            fetchedAt: new Date(),
        };
    }
}
