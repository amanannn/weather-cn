/* weatherIcons.js
 *
 * Symbolic weather icon mapping, semantic colors, unit conversion,
 * and date/time formatting helpers for Weather CN.
 */

import Gio from 'gi://Gio';

const SYMBOLIC_ICON_MAP = {
    '100': ['weather-clear-symbolic'],
    '150': ['weather-clear-night-symbolic', 'weather-clear-symbolic'],
    '101': ['weather-few-clouds-symbolic', 'weather-overcast-symbolic'],
    '102': ['weather-few-clouds-symbolic', 'weather-overcast-symbolic'],
    '103': ['weather-few-clouds-symbolic', 'weather-overcast-symbolic'],
    '151': ['weather-few-clouds-night-symbolic', 'weather-few-clouds-symbolic'],
    '152': ['weather-few-clouds-night-symbolic', 'weather-few-clouds-symbolic'],
    '153': ['weather-few-clouds-night-symbolic', 'weather-few-clouds-symbolic'],
    '104': ['weather-overcast-symbolic', 'weather-cloudy-symbolic'],
    '300': ['weather-showers-scattered-symbolic', 'weather-showers-symbolic'],
    '301': ['weather-showers-scattered-symbolic', 'weather-showers-symbolic'],
    '305': ['weather-showers-scattered-symbolic', 'weather-showers-symbolic'],
    '309': ['weather-showers-scattered-symbolic', 'weather-showers-symbolic'],
    '350': ['weather-showers-scattered-symbolic', 'weather-showers-symbolic'],
    '302': ['weather-storm-symbolic', 'weather-showers-symbolic'],
    '303': ['weather-storm-symbolic', 'weather-showers-symbolic'],
    '304': ['weather-storm-symbolic', 'weather-showers-symbolic'],
    '306': ['weather-showers-symbolic'],
    '307': ['weather-showers-symbolic'],
    '308': ['weather-showers-symbolic'],
    '310': ['weather-showers-symbolic'],
    '311': ['weather-showers-symbolic'],
    '312': ['weather-showers-symbolic'],
    '313': ['weather-freezing-rain-symbolic', 'weather-showers-symbolic'],
    '314': ['weather-showers-symbolic'],
    '315': ['weather-showers-symbolic'],
    '316': ['weather-showers-symbolic'],
    '317': ['weather-showers-symbolic'],
    '318': ['weather-showers-symbolic'],
    '351': ['weather-showers-symbolic'],
    '399': ['weather-showers-symbolic'],
    '404': ['weather-snow-rain-symbolic', 'weather-snow-symbolic'],
    '405': ['weather-snow-rain-symbolic', 'weather-snow-symbolic'],
    '406': ['weather-snow-rain-symbolic', 'weather-snow-symbolic'],
    '456': ['weather-snow-rain-symbolic', 'weather-snow-symbolic'],
    '500': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
    '501': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
    '502': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
    '503': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
    '504': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
    '507': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
    '508': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
    '509': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
    '510': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
    '511': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
    '512': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
    '513': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
    '514': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
    '515': ['weather-fog-symbolic', 'weather-overcast-symbolic'],
};

const TEMP_COLOR_STOPS = [
    [-10, [0.306, 0.659, 1.000]], // #4ea8ff
    [0,   [0.392, 0.824, 1.000]], // #64d2ff
    [10,  [0.369, 0.918, 0.831]], // #5eead4
    [18,  [0.980, 0.800, 0.082]], // #facc15
    [26,  [0.984, 0.573, 0.235]], // #fb923c
    [35,  [0.937, 0.267, 0.267]], // #ef4444
];

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/**
 * Return a Gio.ThemedIcon matching a QWeather icon code with Adwaita fallbacks.
 * @param {string|number} iconCode
 * @returns {Gio.ThemedIcon}
 */
export function getWeatherGIcon(iconCode) {
    const codeStr = String(iconCode ?? '').trim();
    let names = SYMBOLIC_ICON_MAP[codeStr];
    if (!names) {
        const code = Number.parseInt(codeStr, 10);
        if (code >= 400 && code <= 499) {
            names = ['weather-snow-symbolic'];
        } else if (code >= 500 && code <= 515) {
            names = ['weather-fog-symbolic', 'weather-overcast-symbolic'];
        } else if (code >= 300 && code <= 399) {
            names = ['weather-showers-symbolic'];
        } else {
            names = ['weather-none-available-symbolic', 'weather-overcast-symbolic'];
        }
    }
    return Gio.ThemedIcon.new_from_names(names);
}

/**
 * Return a Gio.ThemedIcon for any ordered list of fallback icon names.
 * @param {string[]} names
 * @returns {Gio.ThemedIcon}
 */
export function getSymbolicGIcon(names) {
    return Gio.ThemedIcon.new_from_names(names);
}

/**
 * Map a QWeather icon code to the character dialogue weather category.
 * @param {string|number} iconCode
 * @returns {string}
 */
export function getWeatherType(iconCode) {
    const code = Number.parseInt(String(iconCode ?? ''), 10);
    if (code === 100 || code === 150)
        return 'sunny';
    if ((code >= 101 && code <= 104) || (code >= 151 && code <= 153))
        return 'cloudy';
    if (code >= 300 && code <= 399)
        return 'rain';
    if (code >= 400 && code <= 499)
        return 'snow';
    if (code >= 500 && code <= 515)
        return 'fog';
    if (code === 900)
        return 'hot';
    if (code === 901)
        return 'cold';
    return 'default';
}

/**
 * Return a refined accent tint hex color for popup symbolic weather icons.
 * @param {string|number} iconCode
 * @returns {string}
 */
export function getWeatherTintHex(iconCode) {
    const codeStr = String(iconCode ?? '').trim();
    const code = Number.parseInt(codeStr, 10);
    if (codeStr === '100')
        return '#fbbf24';
    if (codeStr === '150' || codeStr === '151' || codeStr === '152' || codeStr === '153')
        return '#a5b4fc';
    if (code >= 101 && code <= 104)
        return '#cbd5e1';
    if (code >= 302 && code <= 304)
        return '#818cf8';
    if (code >= 300 && code <= 399)
        return '#60a5fa';
    if (code >= 400 && code <= 499)
        return '#bae6fd';
    if (code >= 500 && code <= 515)
        return '#94a3b8';
    return '#cbd5e1';
}

/**
 * Convert a Celsius numeric value to the configured display unit.
 * @param {string|number|null|undefined} tempC
 * @param {number} unit 0 = Celsius, 1 = Fahrenheit
 * @returns {number|null}
 */
export function convertTemp(tempC, unit = 0) {
    if (tempC === null || tempC === undefined || tempC === '')
        return null;
    const num = Number(tempC);
    if (!Number.isFinite(num))
        return null;
    if (unit === 1)
        return Math.round((num * 9) / 5 + 32);
    return Math.round(num);
}

/**
 * Format a Celsius temperature for display in panel or popup.
 * @param {string|number|null|undefined} tempC
 * @param {number} unit 0 = Celsius, 1 = Fahrenheit
 * @param {{ showUnit?: boolean }} [options]
 * @returns {string}
 */
export function formatTemp(tempC, unit = 0, {showUnit = false} = {}) {
    const converted = convertTemp(tempC, unit);
    const suffix = showUnit ? (unit === 1 ? '°F' : '°C') : '°';
    if (converted === null)
        return `--${suffix}`;
    return `${converted}${suffix}`;
}

/**
 * Compute piecewise-linear RGB [0..1] color for a Celsius temperature value.
 * @param {number} tempC
 * @returns {[number, number, number]}
 */
export function tempToRgb(tempC) {
    const t = Number.isFinite(tempC) ? tempC : 15;
    if (t <= TEMP_COLOR_STOPS[0][0])
        return TEMP_COLOR_STOPS[0][1];
    const last = TEMP_COLOR_STOPS[TEMP_COLOR_STOPS.length - 1];
    if (t >= last[0])
        return last[1];

    for (let i = 0; i < TEMP_COLOR_STOPS.length - 1; i++) {
        const [t0, c0] = TEMP_COLOR_STOPS[i];
        const [t1, c1] = TEMP_COLOR_STOPS[i + 1];
        if (t >= t0 && t <= t1) {
            const ratio = (t - t0) / (t1 - t0);
            return [
                c0[0] + (c1[0] - c0[0]) * ratio,
                c0[1] + (c1[1] - c0[1]) * ratio,
                c0[2] + (c1[2] - c0[2]) * ratio,
            ];
        }
    }
    return last[1];
}

/**
 * Format a YYYY-MM-DD date string as 今天, 明天, or local weekday.
 * @param {string} fxDate
 * @param {number} index
 * @returns {string}
 */
export function formatDayLabel(fxDate, index) {
    if (index === 0)
        return '今天';
    if (index === 1)
        return '明天';
    if (typeof fxDate === 'string') {
        const parts = fxDate.split('-').map(p => Number.parseInt(p, 10));
        if (parts.length === 3 && parts.every(Number.isFinite)) {
            const d = new Date(parts[0], parts[1] - 1, parts[2]);
            return WEEKDAYS[d.getDay()] ?? fxDate.slice(5);
        }
        return fxDate.slice(5);
    }
    return '--';
}

/**
 * Format an ISO timestamp like 2026-12-11T20:00+08:00 into 20时.
 * @param {string} fxTime
 * @returns {string}
 */
export function formatHourLabel(fxTime) {
    if (typeof fxTime === 'string') {
        const match = fxTime.match(/T(\d{2}):\d{2}/);
        if (match)
            return `${match[1]}时`;
    }
    return '--';
}

/**
 * Return an accent hex string for an AQI index.
 * @param {number|string} aqi
 * @param {{red?: number, green?: number, blue?: number}|null} [apiColor]
 * @returns {string}
 */
export function getAqiAccentHex(aqi, apiColor = null) {
    if (apiColor && Number.isFinite(apiColor.red) &&
        Number.isFinite(apiColor.green) && Number.isFinite(apiColor.blue)) {
        const toHex = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
        return `#${toHex(apiColor.red)}${toHex(apiColor.green)}${toHex(apiColor.blue)}`;
    }
    const val = Number.parseInt(String(aqi ?? '0'), 10);
    if (val <= 50)
        return '#34d399';
    if (val <= 100)
        return '#facc15';
    if (val <= 150)
        return '#fb923c';
    if (val <= 200)
        return '#f87171';
    if (val <= 300)
        return '#c084fc';
    return '#e11d48';
}

/**
 * Derive foreground, tinted background, border, and dot colors for an alert pill.
 * @param {{color?: {code?: string, red?: number, green?: number, blue?: number}}|null} alert
 * @returns {{fg: string, bg: string, border: string, dot: string}}
 */
export function getAlertColors(alert) {
    const code = String(alert?.color?.code ?? '').toLowerCase();
    if (code === 'red') {
        return {
            fg: '#fca5a5',
            bg: 'rgba(239, 68, 68, 0.16)',
            border: 'rgba(239, 68, 68, 0.36)',
            dot: '#f87171',
        };
    }
    if (code === 'orange') {
        return {
            fg: '#fdba74',
            bg: 'rgba(249, 115, 22, 0.16)',
            border: 'rgba(249, 115, 22, 0.36)',
            dot: '#fb923c',
        };
    }
    if (code === 'blue') {
        return {
            fg: '#93c5fd',
            bg: 'rgba(59, 130, 246, 0.16)',
            border: 'rgba(59, 130, 246, 0.36)',
            dot: '#60a5fa',
        };
    }
    if (code === 'yellow') {
        return {
            fg: '#fde047',
            bg: 'rgba(234, 179, 8, 0.14)',
            border: 'rgba(234, 179, 8, 0.34)',
            dot: '#facc15',
        };
    }
    // Fallback warm vermilion matching user's wallpaper accent
    return {
        fg: '#fdba74',
        bg: 'rgba(201, 77, 25, 0.18)',
        border: 'rgba(201, 77, 25, 0.42)',
        dot: '#e0632c',
    };
}

/**
 * Convert a #RRGGBB hex color to rgba(r, g, b, alpha).
 * @param {string} hex
 * @param {number} alpha
 * @returns {string}
 */
export function hexToRgba(hex, alpha = 1) {
    const clean = String(hex ?? '').trim().replace(/^#/, '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean))
        return `rgba(141, 194, 255, ${alpha})`;
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
