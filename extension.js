/* extension.js
 *
 * Weather CN v2.1 - macOS Tahoe Dark × Boutique ACG Companion for GNOME Shell 45-51.
 * Data source: QWeather (https://dev.qweather.com)
 */

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {
    buildDialogueDeck,
    getBondInfo,
    getCharacterMood,
    getPokeLine,
    listCharacters,
    loadCharacter,
} from './characters.js';
import {QWeatherClient} from './qweather.js';
import {TempRangeBar} from './tempBar.js';
import {
    formatDayLabel,
    formatHourLabel,
    formatTemp,
    getAlertColors,
    getAqiAccentHex,
    getSymbolicGIcon,
    getWeatherGIcon,
    getWeatherTintHex,
    getWeatherType,
    hexToRgba,
} from './weatherIcons.js';

const POKE_WINDOW_MS = 6000;
const POKE_THRESHOLD = 4;

/**
 * Truncate long alert text cleanly for compact popup display.
 * @param {string} text
 * @param {number} maxLen
 * @returns {string}
 */
function truncateText(text, maxLen = 140) {
    const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (clean.length <= maxLen)
        return clean;
    return `${clean.slice(0, maxLen - 1)}…`;
}

/**
 * Configure a St.Label for clean multi-line wrapping without stretching width.
 * @param {St.Label} label
 */
function enableLabelWrap(label) {
    label.clutter_text.line_wrap = true;
    label.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
    label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
}

const WeatherIndicator = GObject.registerClass(
class WeatherIndicator extends PanelMenu.Button {
    _init(extension) {
        super._init(0.5, 'Weather CN');

        this._extension = extension;
        this._settings = extension.getSettings();
        this._client = new QWeatherClient();
        this._isDestroyed = false;
        this._bundle = null;
        this._dialogueDeck = [];
        this._dialogueIndex = 0;
        this._switcherExpanded = false;
        this._pokeTimestamps = [];
        this._lastPokeLine = '';
        this._alertExpanded = false;
        this._isFetching = false;
        this._timeout = null;
        this._debounceTimeout = null;
        this._settingSignals = [];
        this._menuSignalId = null;

        this._characters = listCharacters(this._extension.dir);
        this._character = loadCharacter(
            this._extension.dir,
            this._settings.get_string('character-id')
        );

        this._buildPanel();
        this._buildMenu();
        this._connectSettings();
        this._syncCompanionButtonState();
        this._updatePanelIcon();
        this._renderCompanion();
        this._scheduleRefresh();
        this._refreshWeather();
    }

    _buildPanel() {
        this._panelBox = new St.BoxLayout({
            style_class: 'weather-panel-box',
        });

        this._panelIconBin = new St.Bin({
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._panelTemp = new St.Label({
            text: '--°',
            style_class: 'weather-panel-temp',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._panelAlertDot = new St.Widget({
            style_class: 'weather-panel-alert-dot',
            y_align: Clutter.ActorAlign.CENTER,
            visible: false,
        });

        this._panelBox.add_child(this._panelIconBin);
        this._panelBox.add_child(this._panelTemp);
        this._panelBox.add_child(this._panelAlertDot);
        this.add_child(this._panelBox);
    }

    _buildMenu() {
        this.menu.box.add_style_class_name('weather-cn-popup');

        const hostItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'weather-card-host',
        });

        this._rootBox = new St.BoxLayout({
            style_class: 'weather-card-root',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });

        this._buildHeroSection();
        this._buildAlertSection();
        this._buildCompanionSection();
        this._buildHourlySection();
        this._buildMetricsGrid();
        this._buildForecastSection();
        this._buildFooterBar();

        hostItem.add_child(this._rootBox);
        this.menu.addMenuItem(hostItem);

        this._menuSignalId = this.menu.connect('open-state-changed', (_menu, isOpen) => {
            if (!isOpen && this._switcherExpanded) {
                this._switcherExpanded = false;
                this._switcherDock.visible = false;
            }
        });
    }

    _buildHeroSection() {
        const heroBox = new St.BoxLayout({
            style_class: 'weather-hero',
            x_expand: true,
        });

        const leftCol = new St.BoxLayout({
            style_class: 'weather-hero-left',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });

        const locationRow = new St.BoxLayout({
            style_class: 'weather-location-row',
        });

        const locationIcon = new St.Icon({
            gicon: getSymbolicGIcon(['mark-location-symbolic', 'find-location-symbolic']),
            icon_size: 12,
            style_class: 'weather-location-icon',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._cityLabel = new St.Label({
            text: '定位中…',
            style_class: 'weather-hero-city',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._hiLoLabel = new St.Label({
            text: '',
            style_class: 'weather-hero-hilo',
            y_align: Clutter.ActorAlign.CENTER,
        });

        locationRow.add_child(locationIcon);
        locationRow.add_child(this._cityLabel);
        locationRow.add_child(this._hiLoLabel);

        const tempRow = new St.BoxLayout({
            style_class: 'weather-hero-temp-row',
        });

        this._tempMainLabel = new St.Label({
            text: '--°',
            style_class: 'weather-hero-temp',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._conditionLabel = new St.Label({
            text: '加载中…',
            style_class: 'weather-hero-condition',
            y_align: Clutter.ActorAlign.END,
        });

        tempRow.add_child(this._tempMainLabel);
        tempRow.add_child(this._conditionLabel);

        leftCol.add_child(locationRow);
        leftCol.add_child(tempRow);

        this._heroIcon = new St.Icon({
            gicon: getWeatherGIcon('999'),
            icon_size: 42,
            style_class: 'weather-hero-icon',
            y_align: Clutter.ActorAlign.CENTER,
        });

        heroBox.add_child(leftCol);
        heroBox.add_child(this._heroIcon);
        this._rootBox.add_child(heroBox);
    }

    _buildAlertSection() {
        this._alertButton = new St.Button({
            style_class: 'weather-alert-pill',
            x_expand: true,
            can_focus: true,
            visible: false,
        });

        const inner = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'weather-alert-inner',
            x_expand: true,
        });

        const header = new St.BoxLayout({
            style_class: 'weather-alert-header',
            x_expand: true,
        });

        this._alertIcon = new St.Icon({
            gicon: getSymbolicGIcon(['dialog-warning-symbolic', 'weather-severe-alert-symbolic']),
            icon_size: 13,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._alertTitleLabel = new St.Label({
            text: '',
            style_class: 'weather-alert-title',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._alertChevron = new St.Label({
            text: '详情',
            style_class: 'weather-alert-chevron',
            y_align: Clutter.ActorAlign.CENTER,
        });

        header.add_child(this._alertIcon);
        header.add_child(this._alertTitleLabel);
        header.add_child(this._alertChevron);

        this._alertDetailLabel = new St.Label({
            text: '',
            style_class: 'weather-alert-detail',
            visible: false,
            x_expand: true,
        });
        enableLabelWrap(this._alertDetailLabel);

        inner.add_child(header);
        inner.add_child(this._alertDetailLabel);
        this._alertButton.set_child(inner);

        this._alertButton.connect('clicked', () => {
            this._alertExpanded = !this._alertExpanded;
            this._alertDetailLabel.visible = this._alertExpanded;
            this._alertChevron.text = this._alertExpanded ? '收起' : '详情';
        });

        this._rootBox.add_child(this._alertButton);
    }

    _buildCompanionSection() {
        this._companionContainer = new St.BoxLayout({
            style_class: 'weather-companion-wrap',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            visible: false,
        });

        // 1. Main Boutique ACG Stage Card
        this._companionCard = new St.BoxLayout({
            style_class: 'weather-companion-card',
            x_expand: true,
        });

        this._companionAvatarBin = new St.Bin({
            style_class: 'weather-companion-portrait',
        });

        this._portraitButton = new St.Button({
            style_class: 'weather-portrait-btn',
            can_focus: true,
            y_align: Clutter.ActorAlign.CENTER,
            child: this._companionAvatarBin,
        });
        this._portraitButton.connect('clicked', () => {
            this._switcherExpanded = !this._switcherExpanded;
            this._switcherDock.visible = this._switcherExpanded;
            if (this._switcherExpanded)
                this._rebuildSwitcherDock();
        });

        this._dialogueButton = new St.Button({
            style_class: 'weather-dialogue-btn',
            can_focus: true,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });

        const textCol = new St.BoxLayout({
            style_class: 'weather-companion-text',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });

        // Header row: Name · Title Pill · Mood · Bond Level
        const headerRow = new St.BoxLayout({
            style_class: 'weather-companion-header',
            x_expand: true,
        });

        this._companionNameLabel = new St.Label({
            text: '',
            style_class: 'weather-companion-name',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._companionTitlePill = new St.Label({
            text: '',
            style_class: 'weather-companion-title-pill',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._companionMoodLabel = new St.Label({
            text: '',
            style_class: 'weather-companion-mood',
            y_align: Clutter.ActorAlign.CENTER,
        });

        const headerSpacer = new St.Widget({x_expand: true});

        this._companionBondLabel = new St.Label({
            text: '',
            style_class: 'weather-companion-bond',
            y_align: Clutter.ActorAlign.CENTER,
        });

        headerRow.add_child(this._companionNameLabel);
        headerRow.add_child(this._companionTitlePill);
        headerRow.add_child(this._companionMoodLabel);
        headerRow.add_child(headerSpacer);
        headerRow.add_child(this._companionBondLabel);

        // Middle Quote
        this._companionQuoteLabel = new St.Label({
            text: '',
            style_class: 'weather-companion-quote',
            x_expand: true,
        });
        enableLabelWrap(this._companionQuoteLabel);

        // Bottom Micro Row: Context Tag + Subtle Interaction Hint
        const footerRow = new St.BoxLayout({
            style_class: 'weather-companion-footer',
            x_expand: true,
        });

        this._companionTagLabel = new St.Label({
            text: '',
            style_class: 'weather-companion-tag',
            y_align: Clutter.ActorAlign.CENTER,
        });

        const footerSpacer = new St.Widget({x_expand: true});

        this._companionHintLabel = new St.Label({
            text: '点台词互动 · 点头像换人',
            style_class: 'weather-companion-hint',
            y_align: Clutter.ActorAlign.CENTER,
        });

        footerRow.add_child(this._companionTagLabel);
        footerRow.add_child(footerSpacer);
        footerRow.add_child(this._companionHintLabel);

        textCol.add_child(headerRow);
        textCol.add_child(this._companionQuoteLabel);
        textCol.add_child(footerRow);

        this._dialogueButton.set_child(textCol);
        this._dialogueButton.connect('clicked', () => {
            this._onCompanionInteract();
        });

        this._companionCard.add_child(this._portraitButton);
        this._companionCard.add_child(this._dialogueButton);

        // 2. Collapsible Quick-Switch Character Dock
        this._switcherDock = new St.BoxLayout({
            style_class: 'weather-switcher-dock',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            visible: false,
        });

        this._companionContainer.add_child(this._companionCard);
        this._companionContainer.add_child(this._switcherDock);
        this._rootBox.add_child(this._companionContainer);
    }

    _buildHourlySection() {
        this._hourlyCard = new St.BoxLayout({
            style_class: 'weather-section-card',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            visible: false,
        });

        this._hourlyRow = new St.BoxLayout({
            style_class: 'weather-hourly-row',
            x_expand: true,
        });

        this._hourlyCard.add_child(this._hourlyRow);
        this._rootBox.add_child(this._hourlyCard);
    }

    _createMetricTile(title) {
        const card = new St.BoxLayout({
            style_class: 'weather-metric-card',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });

        const titleLabel = new St.Label({
            text: title,
            style_class: 'weather-metric-title',
        });

        const valueRow = new St.BoxLayout({
            style_class: 'weather-metric-value-row',
        });

        const dot = new St.Widget({
            style_class: 'weather-metric-dot',
            y_align: Clutter.ActorAlign.CENTER,
            visible: false,
        });

        const valueLabel = new St.Label({
            text: '--',
            style_class: 'weather-metric-value',
            y_align: Clutter.ActorAlign.CENTER,
        });

        const badgeLabel = new St.Label({
            text: '',
            style_class: 'weather-metric-badge',
            y_align: Clutter.ActorAlign.CENTER,
            visible: false,
        });

        valueRow.add_child(dot);
        valueRow.add_child(valueLabel);
        valueRow.add_child(badgeLabel);

        const subLabel = new St.Label({
            text: '--',
            style_class: 'weather-metric-sub',
        });

        card.add_child(titleLabel);
        card.add_child(valueRow);
        card.add_child(subLabel);

        return {card, titleLabel, dot, valueLabel, badgeLabel, subLabel};
    }

    _buildMetricsGrid() {
        const grid = new St.BoxLayout({
            style_class: 'weather-metrics-grid',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });

        const row1 = new St.BoxLayout({
            style_class: 'weather-metric-row',
            x_expand: true,
        });
        const row2 = new St.BoxLayout({
            style_class: 'weather-metric-row',
            x_expand: true,
        });

        this._tileFeels = this._createMetricTile('体感温度');
        this._tileHumidity = this._createMetricTile('相对湿度');
        this._tileWind = this._createMetricTile('风向风力');
        this._tileAir = this._createMetricTile('空气质量');

        row1.add_child(this._tileFeels.card);
        row1.add_child(this._tileHumidity.card);
        row2.add_child(this._tileWind.card);
        row2.add_child(this._tileAir.card);

        grid.add_child(row1);
        grid.add_child(row2);
        this._rootBox.add_child(grid);
    }

    _buildForecastSection() {
        this._forecastCard = new St.BoxLayout({
            style_class: 'weather-section-card',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            visible: false,
        });

        const header = new St.BoxLayout({
            style_class: 'weather-forecast-header',
            x_expand: true,
        });

        const title = new St.Label({
            text: '5 日预报',
            style_class: 'weather-section-title',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._sunTimesLabel = new St.Label({
            text: '',
            style_class: 'weather-sun-times',
            y_align: Clutter.ActorAlign.CENTER,
        });

        header.add_child(title);
        header.add_child(this._sunTimesLabel);

        this._forecastRowsBox = new St.BoxLayout({
            style_class: 'weather-forecast-rows',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });

        this._forecastCard.add_child(header);
        this._forecastCard.add_child(this._forecastRowsBox);
        this._rootBox.add_child(this._forecastCard);
    }

    _createFooterButton(iconNames, styleClass, onClick) {
        const btn = new St.Button({
            style_class: `weather-footer-btn ${styleClass}`.trim(),
            can_focus: true,
            child: new St.Icon({
                gicon: getSymbolicGIcon(iconNames),
                icon_size: 14,
            }),
        });
        btn.connect('clicked', onClick);
        return btn;
    }

    _buildFooterBar() {
        const footer = new St.BoxLayout({
            style_class: 'weather-footer-bar',
            x_expand: true,
        });

        this._footerStatusLabel = new St.Label({
            text: '准备就绪',
            style_class: 'weather-footer-status',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });

        const actions = new St.BoxLayout({
            style_class: 'weather-footer-actions',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._companionToggleBtn = this._createFooterButton(
            ['face-smile-symbolic', 'avatar-default-symbolic'],
            'weather-footer-companion-btn',
            () => {
                const next = !this._settings.get_boolean('companion-mode');
                this._settings.set_boolean('companion-mode', next);
            }
        );

        this._refreshBtn = this._createFooterButton(
            ['view-refresh-symbolic'],
            'weather-footer-refresh-btn',
            () => this._refreshWeather()
        );

        this._settingsBtn = this._createFooterButton(
            ['emblem-system-symbolic', 'preferences-system-symbolic'],
            'weather-footer-settings-btn',
            () => {
                this.menu.close();
                this._extension.openPreferences();
            }
        );

        actions.add_child(this._companionToggleBtn);
        actions.add_child(this._refreshBtn);
        actions.add_child(this._settingsBtn);

        footer.add_child(this._footerStatusLabel);
        footer.add_child(actions);
        this._rootBox.add_child(footer);
    }

    _connectSettings() {
        const bind = (key, handler) => {
            const id = this._settings.connect(`changed::${key}`, handler);
            this._settingSignals.push(id);
        };

        bind('character-id', () => {
            this._character = loadCharacter(
                this._extension.dir,
                this._settings.get_string('character-id')
            );
            this._dialogueDeck = [];
            this._dialogueIndex = 0;
            this._pokeTimestamps = [];
            this._lastPokeLine = '';
            this._updatePanelIcon();
            this._syncCompanionButtonState();
            this._renderCompanion();
            if (this._switcherExpanded)
                this._rebuildSwitcherDock();
        });

        bind('panel-icon-style', () => {
            this._updatePanelIcon();
        });

        bind('companion-mode', () => {
            this._syncCompanionButtonState();
            this._updatePanelIcon();
            this._renderCompanion();
        });

        bind('character-accent-theme', () => {
            this._syncCompanionButtonState();
            this._updatePanelIcon();
            this._applyAccentStyling();
            if (this._switcherExpanded)
                this._rebuildSwitcherDock();
        });

        bind('companion-interactions', () => {
            this._updateBondBadge();
        });

        bind('show-alert-dot', () => {
            this._updatePanelAlertDot();
        });

        bind('temp-unit', () => {
            if (this._bundle)
                this._renderBundle(this._bundle);
        });

        bind('refresh-interval', () => {
            this._scheduleRefresh();
        });

        bind('city-id', () => {
            this._refreshWeather();
        });

        const scheduleCredRefresh = () => {
            if (this._debounceTimeout) {
                GLib.source_remove(this._debounceTimeout);
                this._debounceTimeout = null;
            }
            this._debounceTimeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 700, () => {
                this._debounceTimeout = null;
                if (!this._isDestroyed)
                    this._refreshWeather();
                return GLib.SOURCE_REMOVE;
            });
        };

        bind('api-key', scheduleCredRefresh);
        bind('api-host', scheduleCredRefresh);
    }

    _getActiveAccent() {
        const companionOn = this._settings.get_boolean('companion-mode');
        const accentOn = this._settings.get_boolean('character-accent-theme');
        if (companionOn && accentOn && this._character?.accent)
            return this._character.accent;
        return null;
    }

    _syncCompanionButtonState() {
        const enabled = this._settings.get_boolean('companion-mode');
        if (enabled) {
            this._companionToggleBtn.add_style_class_name('active');
            const accent = this._getActiveAccent();
            if (accent) {
                this._companionToggleBtn.style =
                    `background-color: ${hexToRgba(accent, 0.22)}; ` +
                    `border-color: ${hexToRgba(accent, 0.48)}; ` +
                    `color: ${accent};`;
            } else {
                this._companionToggleBtn.style = null;
            }
        } else {
            this._companionToggleBtn.remove_style_class_name('active');
            this._companionToggleBtn.style = null;
        }
    }

    _scheduleRefresh() {
        if (this._timeout) {
            GLib.source_remove(this._timeout);
            this._timeout = null;
        }
        const mins = Math.max(10, Math.min(120, this._settings.get_int('refresh-interval') || 30));
        this._timeout = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, mins * 60, () => {
            if (this._isDestroyed)
                return GLib.SOURCE_REMOVE;
            this._refreshWeather();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _getAvatarUri(character = this._character) {
        const path = character?.avatarPath;
        if (!path)
            return null;
        return Gio.File.new_for_path(path).get_uri();
    }

    _updatePanelIcon() {
        const style = this._settings.get_string('panel-icon-style') || 'symbolic';
        const avatarUri = style === 'avatar' ? this._getAvatarUri() : null;

        if (avatarUri) {
            const accent = this._getActiveAccent();
            const borderCss = accent ? ` border-color: ${hexToRgba(accent, 0.75)};` : '';
            const avatar = new St.Bin({
                style_class: 'weather-panel-avatar',
                style: `background-image: url("${avatarUri}"); background-size: cover;${borderCss}`,
            });
            this._panelIconBin.set_child(avatar);
            return;
        }

        const iconCode = this._bundle?.now?.icon || '999';
        this._panelIconBin.set_child(new St.Icon({
            gicon: getWeatherGIcon(iconCode),
            icon_size: 15,
            style_class: 'weather-panel-icon',
        }));
    }

    _updatePanelAlertDot() {
        const showDot = this._settings.get_boolean('show-alert-dot');
        const alerts = this._bundle?.alerts || [];
        if (showDot && alerts.length > 0) {
            const colors = getAlertColors(alerts[0]);
            this._panelAlertDot.style = `background-color: ${colors.dot};`;
            this._panelAlertDot.visible = true;
        } else {
            this._panelAlertDot.visible = false;
        }
    }

    async _refreshWeather() {
        if (this._isFetching || this._isDestroyed)
            return;

        this._isFetching = true;
        this._footerStatusLabel.text = '正在同步…';

        try {
            const bundle = await this._client.fetchBundle(this._settings);
            if (this._isDestroyed)
                return;
            this._bundle = bundle;
            this._dialogueDeck = [];
            this._dialogueIndex = 0;
            this._renderBundle(bundle);
        } catch (err) {
            if (this._isDestroyed)
                return;
            this._renderError(err);
        } finally {
            this._isFetching = false;
        }
    }

    _renderError(err) {
        const msg = String(err?.message || '');
        if (msg === 'MISSING_API_KEY' || msg === 'MISSING_API_HOST') {
            this._panelTemp.text = '--°';
            this._cityLabel.text = '请配置和风天气';
            this._hiLoLabel.text = '';
            this._tempMainLabel.text = '--°';
            this._conditionLabel.text = '点右下角设置填入 API';
            this._footerStatusLabel.text = '等待初始化配置';
        } else {
            this._footerStatusLabel.text = `更新失败 · ${truncateText(msg, 22)}`;
            if (!this._bundle) {
                this._cityLabel.text = '获取失败';
                this._conditionLabel.text = '请检查网络或 API 配置';
            }
        }
        this._updatePanelIcon();
    }

    _renderBundle(bundle) {
        const unit = this._settings.get_int('temp-unit');
        const {location, now, daily, hourly, air, alerts, indices, fetchedAt} = bundle;

        // Top bar
        this._panelTemp.text = formatTemp(now.temp, unit, {showUnit: unit === 1});
        this._updatePanelIcon();
        this._updatePanelAlertDot();

        // Hero header
        this._cityLabel.text = location.name || '未知城市';
        const today = daily?.[0];
        if (today) {
            this._hiLoLabel.text = `·  最高 ${formatTemp(today.tempMax, unit)}  最低 ${formatTemp(today.tempMin, unit)}`;
        } else {
            this._hiLoLabel.text = '';
        }

        this._tempMainLabel.text = formatTemp(now.temp, unit);
        this._conditionLabel.text = now.text || '--';
        this._heroIcon.gicon = getWeatherGIcon(now.icon);
        this._heroIcon.style = `color: ${getWeatherTintHex(now.icon)};`;

        this._renderAlerts(alerts);
        this._renderCompanion();
        this._renderHourly(now, hourly, unit);
        this._renderMetrics(now, daily, air, indices, unit);
        this._renderForecast(now, daily, unit);

        const timeStr = fetchedAt.toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        });
        this._footerStatusLabel.text = `更新于 ${timeStr}`;
    }

    _renderAlerts(alerts) {
        if (!alerts || alerts.length === 0) {
            this._alertButton.visible = false;
            this._alertExpanded = false;
            this._alertDetailLabel.visible = false;
            return;
        }

        const primary = alerts[0];
        const colors = getAlertColors(primary);
        this._alertButton.style = `background-color: ${colors.bg}; border-color: ${colors.border};`;
        this._alertIcon.style = `color: ${colors.fg};`;
        this._alertTitleLabel.style = `color: ${colors.fg};`;

        const extraCount = alerts.length > 1 ? ` (+${alerts.length - 1})` : '';
        this._alertTitleLabel.text = `${truncateText(primary.headline, 24)}${extraCount}`;
        this._alertDetailLabel.text = truncateText(primary.description || primary.headline, 140);
        this._alertExpanded = false;
        this._alertDetailLabel.visible = false;
        this._alertChevron.text = '详情';
        this._alertButton.visible = true;
    }

    _buildContextForCompanion() {
        const unit = this._settings.get_int('temp-unit');
        const now = this._bundle?.now;
        return {
            weatherType: now ? getWeatherType(now.icon) : 'default',
            temp: now?.temp ?? '--',
            condition: now?.text || '今日',
            alerts: this._bundle?.alerts || [],
            air: this._bundle?.air || null,
            indices: this._bundle?.indices || [],
            tomorrow: this._bundle?.daily?.[1] || null,
            unit,
            nowDate: new Date(),
        };
    }

    _updateBondBadge() {
        const bond = getBondInfo(this._settings.get_int('companion-interactions'));
        this._companionBondLabel.text = `♥ Lv.${bond.level}`;
    }

    _applyAccentStyling() {
        const accent = this._getActiveAccent();
        const avatarUri = this._getAvatarUri();

        if (accent) {
            this._companionCard.style = `border-color: ${hexToRgba(accent, 0.24)};`;
            this._companionTitlePill.style =
                `color: ${accent}; ` +
                `background-color: ${hexToRgba(accent, 0.16)}; ` +
                `border-color: ${hexToRgba(accent, 0.30)};`;
            this._companionTagLabel.style = `color: ${hexToRgba(accent, 0.92)};`;
        } else {
            this._companionCard.style = null;
            this._companionTitlePill.style = null;
            this._companionTagLabel.style = null;
        }

        if (avatarUri) {
            const borderCss = accent
                ? `border-color: ${hexToRgba(accent, 0.72)}; box-shadow: 0 0 12px ${hexToRgba(accent, 0.28)};`
                : '';
            this._companionAvatarBin.set_child(null);
            this._companionAvatarBin.style =
                `background-image: url("${avatarUri}"); background-size: cover; ${borderCss}`;
        } else {
            this._companionAvatarBin.style = null;
            this._companionAvatarBin.set_child(new St.Icon({
                gicon: getSymbolicGIcon(['avatar-default-symbolic']),
                icon_size: 24,
            }));
        }
    }

    _renderCompanion() {
        const enabled = this._settings.get_boolean('companion-mode');
        if (!enabled || !this._character) {
            this._companionContainer.visible = false;
            this._switcherExpanded = false;
            this._switcherDock.visible = false;
            return;
        }

        const ctx = this._buildContextForCompanion();
        this._dialogueDeck = buildDialogueDeck(this._character, ctx);
        if (this._dialogueDeck.length === 0) {
            this._companionContainer.visible = false;
            return;
        }

        if (this._dialogueIndex >= this._dialogueDeck.length)
            this._dialogueIndex = 0;

        const entry = this._dialogueDeck[this._dialogueIndex];
        const hasAlert = (this._bundle?.alerts?.length || 0) > 0;
        const mood = getCharacterMood(this._character, ctx.weatherType, hasAlert);

        this._companionNameLabel.text = this._character.label || this._character.id;
        this._companionTitlePill.text = this._character.title || '天气伴侣';
        this._companionMoodLabel.text = mood;
        this._companionMoodLabel.visible = mood !== '';
        this._updateBondBadge();

        this._companionQuoteLabel.text = entry.text;
        this._companionTagLabel.text = entry.tag;

        this._applyAccentStyling();
        this._companionContainer.visible = true;
    }

    _onCompanionInteract() {
        if (!this._character)
            return;

        const prevCount = this._settings.get_int('companion-interactions');
        this._settings.set_int('companion-interactions', prevCount + 1);

        const nowMs = Date.now();
        this._pokeTimestamps = this._pokeTimestamps.filter(t => nowMs - t <= POKE_WINDOW_MS);
        this._pokeTimestamps.push(nowMs);

        if (this._pokeTimestamps.length >= POKE_THRESHOLD) {
            const pokeLine = getPokeLine(this._character, this._lastPokeLine);
            this._pokeTimestamps = [];
            if (pokeLine) {
                this._lastPokeLine = pokeLine;
                this._companionTagLabel.text = '戳一戳';
                this._companionQuoteLabel.text = pokeLine;
                return;
            }
        }

        if (this._dialogueDeck.length === 0) {
            this._dialogueDeck = buildDialogueDeck(this._character, this._buildContextForCompanion());
            this._dialogueIndex = 0;
        } else {
            this._dialogueIndex = (this._dialogueIndex + 1) % this._dialogueDeck.length;
        }

        const entry = this._dialogueDeck[this._dialogueIndex];
        if (entry) {
            this._companionTagLabel.text = entry.tag;
            this._companionQuoteLabel.text = entry.text;
        }
    }

    _rebuildSwitcherDock() {
        this._switcherDock.destroy_all_children();
        if (!this._characters || this._characters.length === 0)
            return;

        const currentId = this._character?.id || this._settings.get_string('character-id');
        const accentEnabled = this._settings.get_boolean('character-accent-theme');
        const perRow = 9;

        for (let i = 0; i < this._characters.length; i += perRow) {
            const slice = this._characters.slice(i, i + perRow);
            const row = new St.BoxLayout({
                style_class: 'weather-switcher-row',
                x_expand: true,
                x_align: Clutter.ActorAlign.CENTER,
            });

            for (const char of slice) {
                const isSelected = char.id === currentId;
                const uri = this._getAvatarUri(char);
                let style = uri
                    ? `background-image: url("${uri}"); background-size: cover;`
                    : '';
                if (isSelected) {
                    const ringColor = accentEnabled ? char.accent : '#8dc2ff';
                    style += ` border-color: ${ringColor}; box-shadow: 0 0 8px ${hexToRgba(ringColor, 0.55)};`;
                }

                const btn = new St.Button({
                    style_class: isSelected ? 'weather-switcher-btn active' : 'weather-switcher-btn',
                    can_focus: true,
                    style: style || null,
                });

                if (!uri) {
                    btn.set_child(new St.Label({
                        text: (char.label || '?').slice(0, 1),
                        y_align: Clutter.ActorAlign.CENTER,
                        x_align: Clutter.ActorAlign.CENTER,
                    }));
                }

                btn.connect('clicked', () => {
                    this._switcherExpanded = false;
                    this._switcherDock.visible = false;
                    if (this._settings.get_string('character-id') !== char.id)
                        this._settings.set_string('character-id', char.id);
                });

                row.add_child(btn);
            }

            this._switcherDock.add_child(row);
        }
    }

    _renderHourly(now, hourly, unit) {
        this._hourlyRow.destroy_all_children();

        const slots = [
            {
                label: '现在',
                icon: now.icon,
                temp: now.temp,
                pop: null,
                isNow: true,
            },
            ...(hourly || []).slice(0, 5).map(item => ({
                label: formatHourLabel(item.fxTime),
                icon: item.icon,
                temp: item.temp,
                pop: Number.parseInt(String(item.pop ?? '0'), 10),
                isNow: false,
            })),
        ];

        if (slots.length <= 1) {
            this._hourlyCard.visible = false;
            return;
        }

        for (const slot of slots) {
            const col = new St.BoxLayout({
                style_class: slot.isNow ? 'weather-hour-col now' : 'weather-hour-col',
                orientation: Clutter.Orientation.VERTICAL,
                x_expand: true,
            });

            const timeLabel = new St.Label({
                text: slot.label,
                style_class: 'weather-hour-time',
                x_align: Clutter.ActorAlign.CENTER,
            });

            const icon = new St.Icon({
                gicon: getWeatherGIcon(slot.icon),
                icon_size: 16,
                style_class: 'weather-hour-icon',
                style: `color: ${getWeatherTintHex(slot.icon)};`,
                x_align: Clutter.ActorAlign.CENTER,
            });

            const tempLabel = new St.Label({
                text: formatTemp(slot.temp, unit),
                style_class: 'weather-hour-temp',
                x_align: Clutter.ActorAlign.CENTER,
            });

            col.add_child(timeLabel);
            col.add_child(icon);
            col.add_child(tempLabel);

            if (Number.isFinite(slot.pop) && slot.pop >= 20) {
                col.add_child(new St.Label({
                    text: `${slot.pop}%`,
                    style_class: 'weather-hour-pop',
                    x_align: Clutter.ActorAlign.CENTER,
                }));
            }

            this._hourlyRow.add_child(col);
        }

        this._hourlyCard.visible = true;
    }

    _renderMetrics(now, daily, air, indices, unit) {
        const dressIdx = (indices || []).find(i => i.type === '3');
        const sportIdx = (indices || []).find(i => i.type === '1');
        const uvIdx = (indices || []).find(i => i.type === '5');
        const today = daily?.[0];

        // 1. Feels like
        this._tileFeels.valueLabel.text = formatTemp(now.feelsLike, unit);
        this._tileFeels.subLabel.text = dressIdx
            ? `穿衣 · ${dressIdx.category}`
            : (sportIdx ? `运动 · ${sportIdx.category}` : `露点 ${formatTemp(now.dew, unit)}`);

        // 2. Humidity
        this._tileHumidity.valueLabel.text = now.humidity ? `${now.humidity}%` : '--';
        this._tileHumidity.subLabel.text = now.vis ? `能见度 ${now.vis} km` : '湿度适中';

        // 3. Wind
        const windDir = now.windDir || '风向';
        const windScale = now.windScale ? `${now.windScale}级` : '--';
        this._tileWind.valueLabel.text = `${windDir} ${windScale}`;
        this._tileWind.subLabel.text = now.pressure ? `气压 ${now.pressure} hPa` : '--';

        // 4. Air Quality (v1) or graceful Sun/UV fallback
        if (air) {
            const accent = getAqiAccentHex(air.aqi, air.color);
            this._tileAir.titleLabel.text = '空气质量';
            this._tileAir.dot.visible = true;
            this._tileAir.dot.style = `background-color: ${accent};`;
            this._tileAir.valueLabel.text = `AQI ${air.aqiDisplay}`;
            this._tileAir.badgeLabel.visible = true;
            this._tileAir.badgeLabel.text = air.category;
            this._tileAir.badgeLabel.style = `color: ${accent};`;
            this._tileAir.subLabel.text = air.primaryPollutant
                ? `首要 · ${air.primaryPollutant}`
                : '空气质量监测';
        } else {
            this._tileAir.titleLabel.text = '紫外线';
            this._tileAir.dot.visible = false;
            this._tileAir.badgeLabel.visible = false;
            this._tileAir.valueLabel.text = uvIdx ? uvIdx.category : (today?.uvIndex ? `UV ${today.uvIndex}` : '--');
            this._tileAir.subLabel.text = today?.sunrise && today?.sunset
                ? `日出 ${today.sunrise} · 日落 ${today.sunset}`
                : '今日光照';
        }
    }

    _renderForecast(now, daily, unit) {
        this._forecastRowsBox.destroy_all_children();

        const days = (daily || []).slice(0, 5);
        if (days.length === 0) {
            this._forecastCard.visible = false;
            return;
        }

        const today = days[0];
        this._sunTimesLabel.text = today?.sunrise && today?.sunset
            ? `日出 ${today.sunrise} · 日落 ${today.sunset}`
            : '';

        const mins = days.map(d => Number(d.tempMin)).filter(Number.isFinite);
        const maxs = days.map(d => Number(d.tempMax)).filter(Number.isFinite);
        const weekMin = mins.length > 0 ? Math.min(...mins) : 0;
        const weekMax = maxs.length > 0 ? Math.max(...maxs) : 10;
        const curTempC = Number(now.temp);

        days.forEach((day, idx) => {
            const row = new St.BoxLayout({
                style_class: 'weather-forecast-row',
                x_expand: true,
            });

            const dayLabel = new St.Label({
                text: formatDayLabel(day.fxDate, idx),
                style_class: idx === 0 ? 'weather-forecast-day today' : 'weather-forecast-day',
                y_align: Clutter.ActorAlign.CENTER,
            });

            const icon = new St.Icon({
                gicon: getWeatherGIcon(day.iconDay),
                icon_size: 16,
                style_class: 'weather-forecast-icon',
                style: `color: ${getWeatherTintHex(day.iconDay)};`,
                y_align: Clutter.ActorAlign.CENTER,
            });

            const minLabel = new St.Label({
                text: formatTemp(day.tempMin, unit),
                style_class: 'weather-forecast-min',
                y_align: Clutter.ActorAlign.CENTER,
            });

            const bar = new TempRangeBar({
                dayMin: Number(day.tempMin),
                dayMax: Number(day.tempMax),
                weekMin,
                weekMax,
                currentTemp: idx === 0 && Number.isFinite(curTempC) ? curTempC : null,
            });

            const maxLabel = new St.Label({
                text: formatTemp(day.tempMax, unit),
                style_class: 'weather-forecast-max',
                y_align: Clutter.ActorAlign.CENTER,
            });

            row.add_child(dayLabel);
            row.add_child(icon);
            row.add_child(minLabel);
            row.add_child(bar);
            row.add_child(maxLabel);

            this._forecastRowsBox.add_child(row);
        });

        this._forecastCard.visible = true;
    }

    destroy() {
        this._isDestroyed = true;

        if (this._menuSignalId && this.menu) {
            this.menu.disconnect(this._menuSignalId);
            this._menuSignalId = null;
        }

        for (const id of this._settingSignals)
            this._settings?.disconnect(id);
        this._settingSignals = [];

        if (this._timeout) {
            GLib.source_remove(this._timeout);
            this._timeout = null;
        }

        if (this._debounceTimeout) {
            GLib.source_remove(this._debounceTimeout);
            this._debounceTimeout = null;
        }

        if (this._client) {
            this._client.destroy();
            this._client = null;
        }

        super.destroy();
    }
});

export default class WeatherExtension extends Extension {
    enable() {
        this._indicator = new WeatherIndicator(this);
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    disable() {
        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }
    }
}
