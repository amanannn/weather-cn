/* characters.js
 *
 * Character loading, bond progression, mood badges, and contextual ACG dialogue deck.
 */

import Gio from 'gi://Gio';

import {convertTemp} from './weatherIcons.js';

const TIME_SLOT_LABELS = {
    morning: '早安问候',
    afternoon: '午后小憩',
    evening: '傍晚归途',
    lateNight: '深夜提醒',
};

/**
 * Find the avatar file path (.jpg or .png) inside characters/ for a character ID.
 * @param {Gio.File} charactersDir
 * @param {string} characterId
 * @returns {string|null}
 */
function findAvatarPath(charactersDir, characterId) {
    for (const ext of ['jpg', 'png']) {
        const file = charactersDir.get_child(`${characterId}.${ext}`);
        if (file.query_exists(null))
            return file.get_path();
    }
    return null;
}

/**
 * Normalize loaded character fields with safe defaults.
 * @param {object} parsed
 * @param {Gio.File} dir
 * @param {string} fallbackId
 * @returns {object}
 */
function normalizeCharacter(parsed, dir, fallbackId) {
    const id = parsed.id || fallbackId;
    return {
        ...parsed,
        id,
        label: parsed.label || id,
        title: parsed.title || '天气伴侣',
        accent: parsed.accent || '#8dc2ff',
        avatarPath: findAvatarPath(dir, id),
    };
}

/**
 * Apply {key} template substitutions cleanly.
 * @param {string} template
 * @param {object} vars
 * @returns {string}
 */
function renderTemplate(template, vars) {
    let out = String(template ?? '');
    for (const [key, value] of Object.entries(vars || {}))
        out = out.replaceAll(`{${key}}`, String(value ?? ''));
    return out.replace(/\s+/g, ' ').trim();
}

/**
 * Strip leading decorative emojis from legacy index templates for clean card typography.
 * @param {string} text
 * @returns {string}
 */
function stripLeadingEmoji(text) {
    return String(text ?? '')
        .replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '')
        .trim();
}

/**
 * Pick one random item from an array, optionally avoiding excludeVal.
 * @param {Array<string>} list
 * @param {string} [excludeVal='']
 * @returns {string}
 */
function pickRandom(list, excludeVal = '') {
    if (!Array.isArray(list) || list.length === 0)
        return '';
    const pool = (list.length > 1 && excludeVal)
        ? list.filter(item => item !== excludeVal)
        : list;
    const finalPool = pool.length > 0 ? pool : list;
    return finalPool[Math.floor(Math.random() * finalPool.length)];
}

/**
 * Load all character definitions from the extension's characters/ directory.
 * @param {Gio.File} extensionDir
 * @returns {Array<object>}
 */
export function listCharacters(extensionDir) {
    try {
        const dir = extensionDir.get_child('characters');
        if (!dir.query_exists(null))
            return [];

        const chars = [];
        const enumerator = dir.enumerate_children(
            'standard::name',
            Gio.FileQueryInfoFlags.NONE,
            null
        );

        const decoder = new TextDecoder('utf-8');
        let info;
        while ((info = enumerator.next_file(null))) {
            const name = info.get_name();
            if (!name.endsWith('.json'))
                continue;
            try {
                const file = dir.get_child(name);
                const [ok, contents] = file.load_contents(null);
                if (!ok)
                    continue;
                const parsed = JSON.parse(decoder.decode(contents));
                if (!parsed || !parsed.id)
                    continue;
                chars.push(normalizeCharacter(parsed, dir, parsed.id));
            } catch (e) {
                console.warn(`[Weather CN] Failed to load character ${name}: ${e.message}`);
            }
        }
        enumerator.close(null);

        return chars.sort((a, b) => a.id.localeCompare(b.id));
    } catch (e) {
        console.warn(`[Weather CN] Failed to scan characters dir: ${e.message}`);
        return [];
    }
}

/**
 * Load a single character definition and its resolved avatarPath.
 * @param {Gio.File} extensionDir
 * @param {string} characterId
 * @returns {object|null}
 */
export function loadCharacter(extensionDir, characterId) {
    const id = (characterId || 'genki').trim();
    const dir = extensionDir.get_child('characters');
    const tryIds = id === 'genki' ? ['genki'] : [id, 'genki'];
    const decoder = new TextDecoder('utf-8');

    for (const candidate of tryIds) {
        try {
            const file = dir.get_child(`${candidate}.json`);
            if (!file.query_exists(null))
                continue;
            const [ok, contents] = file.load_contents(null);
            if (!ok)
                continue;
            const parsed = JSON.parse(decoder.decode(contents));
            return normalizeCharacter(parsed, dir, candidate);
        } catch (e) {
            console.warn(`[Weather CN] Failed to parse character ${candidate}: ${e.message}`);
        }
    }
    return null;
}

/**
 * Compute bond tier from interaction count.
 * @param {number} count
 * @returns {{level: number, label: string, count: number}}
 */
export function getBondInfo(count) {
    const n = Math.max(0, Number.parseInt(String(count ?? 0), 10) || 0);
    if (n >= 120)
        return {level: 5, label: '契约', count: n};
    if (n >= 50)
        return {level: 4, label: '羁绊', count: n};
    if (n >= 20)
        return {level: 3, label: '默契', count: n};
    if (n >= 5)
        return {level: 2, label: '熟络', count: n};
    return {level: 1, label: '初见', count: n};
}

/**
 * Determine current time-of-day slot for contextual greetings.
 * @param {Date} [date]
 * @returns {'morning'|'afternoon'|'evening'|'lateNight'}
 */
export function getTimeSlot(date = new Date()) {
    const h = date.getHours();
    if (h >= 5 && h <= 10)
        return 'morning';
    if (h >= 11 && h <= 16)
        return 'afternoon';
    if (h >= 17 && h <= 22)
        return 'evening';
    return 'lateNight';
}

/**
 * Return a clean single-kaomoji mood badge for the character.
 * @param {object|null} character
 * @param {string} weatherType
 * @param {boolean} [hasAlert=false]
 * @returns {string}
 */
export function getCharacterMood(character, weatherType, hasAlert = false) {
    if (!character)
        return '';
    const moods = character.moods;
    if (moods && typeof moods === 'object') {
        if (hasAlert && moods.alert)
            return moods.alert;
        if (moods[weatherType])
            return moods[weatherType];
        if (weatherType === 'fog' && moods.cloudy)
            return moods.cloudy;
        if (moods.default)
            return moods.default;
    }

    const km = character.kaomoji;
    if (km && typeof km === 'object') {
        const list = km[weatherType] || (weatherType === 'fog' ? km.cloudy : null) || km.default;
        if (Array.isArray(list) && list.length > 0)
            return stripLeadingEmoji(list[0]) || list[0];
    }
    return '';
}

/**
 * Build a deduplicated, context-aware deck of { tag, text } dialogue entries.
 * @param {object|null} character
 * @param {object} context
 * @returns {Array<{tag: string, text: string}>}
 */
export function buildDialogueDeck(character, context = {}) {
    if (!character?.lines)
        return [];

    const {
        weatherType = 'default',
        temp = '--',
        condition = '未知',
        alerts = [],
        air = null,
        indices = [],
        tomorrow = null,
        unit = 0,
        nowDate = new Date(),
    } = context;

    const lines = character.lines;
    const deck = [];
    const seen = new Set();

    const pushItem = (tag, rawText) => {
        const text = String(rawText ?? '').replace(/\s+/g, ' ').trim();
        if (!text || seen.has(text))
            return;
        seen.add(text);
        deck.push({tag, text});
    };

    // 1. Primary current weather line
    const current = lines.current || {};
    const primaryPool = (Array.isArray(current[weatherType]) && current[weatherType].length > 0)
        ? current[weatherType]
        : (weatherType === 'fog' && Array.isArray(current.cloudy) && current.cloudy.length > 0)
            ? current.cloudy
            : (Array.isArray(current.default) ? current.default : []);
    const tempVal = convertTemp(temp, unit);
    const vars = {
        temp: tempVal !== null ? String(tempVal) : String(temp),
        condition,
    };

    const renderedWeather = primaryPool.map(t => renderTemplate(t, vars)).filter(Boolean);
    if (renderedWeather.length > 0)
        pushItem('天气播报', renderedWeather[Math.floor(Math.random() * renderedWeather.length)]);

    // 2. Official meteorological alert line (when active)
    if (Array.isArray(alerts) && alerts.length > 0 && Array.isArray(lines.alert) && lines.alert.length > 0) {
        const eventName = alerts[0].eventName || alerts[0].headline || '气象预警';
        const tmpl = pickRandom(lines.alert);
        if (tmpl)
            pushItem('预警播报', renderTemplate(tmpl, {event: eventName}));
    }

    // 3. Air quality reminder (when AQI > 100)
    if (air && Number(air.aqi) > 100 && Array.isArray(lines.airPoor) && lines.airPoor.length > 0) {
        const tmpl = pickRandom(lines.airPoor);
        if (tmpl) {
            pushItem('空气提醒', renderTemplate(tmpl, {
                aqi: air.aqiDisplay || String(air.aqi),
                category: air.category || '污染',
            }));
        }
    }

    // 4. Time-of-day greeting
    const slot = getTimeSlot(nowDate);
    const timePool = lines.time?.[slot];
    if (Array.isArray(timePool) && timePool.length > 0)
        pushItem(TIME_SLOT_LABELS[slot], pickRandom(timePool));

    // 5. Dressing advice from QWeather indices (type 3)
    const dressIdx = Array.isArray(indices) ? indices.find(i => i.type === '3') : null;
    const dressTmpl = lines.indices?.['3'];
    if (dressIdx && dressTmpl) {
        let shortAdvice = String(dressIdx.text || '').split('。')[0] || '';
        if (shortAdvice.length > 36)
            shortAdvice = `${shortAdvice.slice(0, 35)}…`;
        else if (shortAdvice)
            shortAdvice += '。';
        const rendered = stripLeadingEmoji(renderTemplate(dressTmpl, {
            category: dressIdx.category || '',
            text: shortAdvice,
        }));
        if (rendered)
            pushItem('穿衣叮嘱', rendered);
    }

    // 6. Tomorrow forecast preview
    if (tomorrow && Array.isArray(lines.forecast) && lines.forecast.length > 0) {
        const tMin = convertTemp(tomorrow.tempMin, unit);
        const tMax = convertTemp(tomorrow.tempMax, unit);
        const tmpl = pickRandom(lines.forecast);
        if (tmpl) {
            pushItem('明日预言', renderTemplate(tmpl, {
                day: '明天',
                condition: tomorrow.textDay || '',
                tempMin: tMin !== null ? String(tMin) : String(tomorrow.tempMin ?? '--'),
                tempMax: tMax !== null ? String(tMax) : String(tomorrow.tempMax ?? '--'),
            }));
        }
    }

    // 7. Extra weather variants so cycling feels fresh
    for (const extra of renderedWeather.slice(0, 2))
        pushItem('天气播报', extra);

    if (deck.length === 0 && Array.isArray(current.default)) {
        for (const t of current.default)
            pushItem('天气播报', renderTemplate(t, vars));
    }

    return deck;
}

/**
 * Pick a playful hidden poke easter-egg line.
 * @param {object|null} character
 * @param {string} [excludeLine='']
 * @returns {string}
 */
export function getPokeLine(character, excludeLine = '') {
    return pickRandom(character?.lines?.poke, excludeLine);
}

/**
 * Legacy helper kept for compatibility: returns a single clean companion line.
 * @param {object|null} character
 * @param {string} weatherType
 * @param {{temp?: string|number, condition?: string}} vars
 * @param {string} [excludeLine='']
 * @returns {string}
 */
export function getCompanionLine(character, weatherType, vars, excludeLine = '') {
    const current = character?.lines?.current;
    if (!current)
        return '';

    const rawList = (Array.isArray(current[weatherType]) && current[weatherType].length > 0)
        ? current[weatherType]
        : (weatherType === 'fog' && Array.isArray(current.cloudy) && current.cloudy.length > 0)
            ? current.cloudy
            : (Array.isArray(current.default) ? current.default : []);

    const rendered = rawList.map(t => renderTemplate(t, vars)).filter(Boolean);
    return pickRandom(rendered, excludeLine);
}
