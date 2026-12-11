/* prefs.js
 *
 * Weather CN v2.0 Preferences - Libadwaita 2-Tab UI.
 */

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Soup from 'gi://Soup?version=3.0';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {getBondInfo, listCharacters} from './characters.js';

const PREFS_CSS = `
.weather-prefs-avatar {
    border-radius: 999px;
    border: 1px solid alpha(currentColor, 0.18);
}
`;

export default class WeatherCNPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const httpSession = new Soup.Session({timeout: 15});
        const cancellable = new Gio.Cancellable();

        window.set_default_size(560, 680);

        const cssProvider = new Gtk.CssProvider();
        cssProvider.load_from_data(PREFS_CSS, -1);
        const display = Gdk.Display.get_default();
        if (display) {
            Gtk.StyleContext.add_provider_for_display(
                display,
                cssProvider,
                Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
            );
        }

        window.connect('close-request', () => {
            cancellable.cancel();
            httpSession.abort();
            return false;
        });

        window.add(this._buildAppearancePage(settings));
        window.add(this._buildLocationPage(settings, httpSession, cancellable));
    }

    _buildAppearancePage(settings) {
        const page = new Adw.PreferencesPage({
            title: '外观与陪伴',
            icon_name: 'preferences-desktop-symbolic',
        });

        // 1. 顶栏与弹窗风格
        const styleGroup = new Adw.PreferencesGroup({
            title: '顶栏与弹窗风格',
            description: '贴合 macOS Tahoe 纤细顶栏与克制卡片布局',
        });
        page.add(styleGroup);

        const panelStyleRow = new Adw.ComboRow({
            title: '顶栏图标风格',
            subtitle: '默认使用单色线性气象符号融入 28px 顶栏',
            model: Gtk.StringList.new(['macOS 单色天气符号', '圆形角色头像']),
        });
        const syncPanelStyle = () => {
            const val = settings.get_string('panel-icon-style');
            panelStyleRow.set_selected(val === 'avatar' ? 1 : 0);
        };
        syncPanelStyle();
        panelStyleRow.connect('notify::selected', () => {
            const target = panelStyleRow.get_selected() === 1 ? 'avatar' : 'symbolic';
            if (settings.get_string('panel-icon-style') !== target)
                settings.set_string('panel-icon-style', target);
        });
        styleGroup.add(panelStyleRow);

        const companionRow = new Adw.SwitchRow({
            title: '轻陪伴模式',
            subtitle: '在弹窗内保留精致立绘、互动台词与快速切角坞，关闭即切换纯净卡片',
        });
        settings.bind('companion-mode', companionRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        styleGroup.add(companionRow);

        const accentThemeRow = new Adw.SwitchRow({
            title: '角色专属应援色',
            subtitle: '根据当前陪伴角色的主题色柔和点亮弹窗徽章与头像外框',
        });
        settings.bind('character-accent-theme', accentThemeRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        styleGroup.add(accentThemeRow);

        const alertDotRow = new Adw.SwitchRow({
            title: '顶栏气象预警提示点',
            subtitle: '当存在生效的官方气象预警时，在顶栏温度旁显示微型指示点',
        });
        settings.bind('show-alert-dot', alertDotRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        styleGroup.add(alertDotRow);

        // 2. 数据与单位
        const dataGroup = new Adw.PreferencesGroup({
            title: '数据与单位',
        });
        page.add(dataGroup);

        const unitRow = new Adw.ComboRow({
            title: '温度单位',
            model: Gtk.StringList.new(['摄氏度 (°C)', '华氏度 (°F)']),
        });
        unitRow.set_selected(settings.get_int('temp-unit') === 1 ? 1 : 0);
        unitRow.connect('notify::selected', () => {
            const target = unitRow.get_selected() === 1 ? 1 : 0;
            if (settings.get_int('temp-unit') !== target)
                settings.set_int('temp-unit', target);
        });
        dataGroup.add(unitRow);

        const intervalRow = new Adw.SpinRow({
            title: '自动刷新间隔（分钟）',
            subtitle: '建议 30 分钟以上以节省每日免费 API 配额',
            adjustment: new Gtk.Adjustment({
                lower: 10,
                upper: 120,
                step_increment: 5,
                page_increment: 15,
                value: settings.get_int('refresh-interval') || 30,
            }),
        });
        settings.bind('refresh-interval', intervalRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        dataGroup.add(intervalRow);

        // 3. 陪伴角色
        const characters = listCharacters(this.dir);
        const charGroup = new Adw.PreferencesGroup({
            title: '陪伴角色',
            description: '仅在启用轻陪伴模式或头像顶栏时展示',
        });
        page.add(charGroup);

        const currentId = settings.get_string('character-id') || 'genki';
        const currentChar = characters.find(c => c.id === currentId) || characters[0];

        const formatCharTitle = c => (c ? `${c.label} · ${c.title}` : '未选择');
        const formatBondText = () => {
            const bond = getBondInfo(settings.get_int('companion-interactions'));
            return `羁绊等级：Lv.${bond.level} ${bond.label}（累计互动 ${bond.count} 次）`;
        };

        const statusRow = new Adw.ActionRow({
            title: formatCharTitle(currentChar),
            subtitle: formatBondText(),
        });
        const resetBondBtn = new Gtk.Button({
            label: '重置',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
            tooltip_text: '重置累计互动次数',
        });
        resetBondBtn.connect('clicked', () => {
            settings.set_int('companion-interactions', 0);
        });
        statusRow.add_suffix(resetBondBtn);
        charGroup.add(statusRow);

        const charList = new Gtk.ListBox({
            selection_mode: Gtk.SelectionMode.NONE,
            css_classes: ['boxed-list'],
        });
        charGroup.add(charList);

        const checkIcons = new Map();
        for (const char of characters) {
            const row = new Adw.ActionRow({
                title: formatCharTitle(char),
                subtitle: this._getExampleLine(char),
                activatable: true,
            });

            const avatarWidget = this._createAvatarThumbnail(char.avatarPath);
            if (avatarWidget)
                row.add_prefix(avatarWidget);

            const checkIcon = new Gtk.Image({
                icon_name: 'object-select-symbolic',
                css_classes: ['accent'],
                visible: char.id === currentId,
            });
            row.add_suffix(checkIcon);
            checkIcons.set(char.id, checkIcon);

            row.connect('activated', () => {
                settings.set_string('character-id', char.id);
            });

            charList.append(row);
        }

        const charChangedId = settings.connect('changed::character-id', () => {
            const nextId = settings.get_string('character-id');
            const selected = characters.find(c => c.id === nextId);
            if (selected)
                statusRow.set_title(formatCharTitle(selected));
            for (const [id, icon] of checkIcons.entries())
                icon.visible = id === nextId;
        });

        const bondChangedId = settings.connect('changed::companion-interactions', () => {
            statusRow.set_subtitle(formatBondText());
        });

        page.connect('destroy', () => {
            settings.disconnect(charChangedId);
            settings.disconnect(bondChangedId);
        });

        return page;
    }

    _buildLocationPage(settings, httpSession, cancellable) {
        const page = new Adw.PreferencesPage({
            title: '城市与接口',
            icon_name: 'mark-location-symbolic',
        });

        // 1. 当前城市
        const cityGroup = new Adw.PreferencesGroup({
            title: '当前城市',
        });
        page.add(cityGroup);

        const formatCitySubtitle = () => {
            const name = settings.get_string('city-name') || '未设置';
            const id = settings.get_string('city-id') || '--';
            const lat = settings.get_string('city-lat');
            const lon = settings.get_string('city-lon');
            const coords = (lat && lon) ? ` · ${lat}, ${lon}` : '';
            return `${name} (${id})${coords}`;
        };

        const cityStatusRow = new Adw.ActionRow({
            title: '已选城市',
            subtitle: formatCitySubtitle(),
        });
        cityGroup.add(cityStatusRow);

        const searchRow = new Adw.EntryRow({
            title: '搜索城市（支持中文或拼音）',
        });
        const searchBtn = new Gtk.Button({
            icon_name: 'system-search-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
            tooltip_text: '搜索城市',
        });
        searchRow.add_suffix(searchBtn);
        cityGroup.add(searchRow);

        const resultsGroup = new Adw.PreferencesGroup({
            title: '搜索结果',
            visible: false,
        });
        page.add(resultsGroup);

        const resultsList = new Gtk.ListBox({
            selection_mode: Gtk.SelectionMode.NONE,
            css_classes: ['boxed-list'],
        });
        resultsGroup.add(resultsList);

        const doSearch = async () => {
            const query = searchRow.get_text().trim();
            if (!query)
                return;

            const apiKey = settings.get_string('api-key').trim();
            const apiHost = settings.get_string('api-host').trim();
            if (!apiKey || !apiHost) {
                resultsGroup.visible = true;
                this._showMessage(resultsList, '请先在下方填写 API Key 和 API Host');
                return;
            }

            resultsGroup.visible = true;
            this._showMessage(resultsList, '搜索中…');

            try {
                const url = `https://${apiHost}/geo/v2/city/lookup?location=${encodeURIComponent(query)}&lang=zh&range=cn`;
                const data = await this._httpGetText(httpSession, cancellable, url, apiKey);
                const json = JSON.parse(data);
                if (json.code !== '200' || !Array.isArray(json.location) || json.location.length === 0) {
                    this._showMessage(resultsList, '未找到匹配城市');
                    return;
                }
                this._populateResults(resultsList, json.location, settings, () => {
                    cityStatusRow.set_subtitle(formatCitySubtitle());
                });
            } catch (e) {
                this._showMessage(resultsList, `查询失败: ${e.message}`);
            }
        };

        searchBtn.connect('clicked', doSearch);
        searchRow.connect('entry-activated', doSearch);

        // 2. 和风天气 API
        const apiGroup = new Adw.PreferencesGroup({
            title: '和风天气 API',
            description: '在 dev.qweather.com 控制台查看你的专属 API Host 与 Key',
        });
        page.add(apiGroup);

        const apiKeyRow = new Adw.PasswordEntryRow({
            title: 'API Key',
        });
        apiKeyRow.set_text(settings.get_string('api-key'));
        apiKeyRow.connect('changed', () => {
            settings.set_string('api-key', apiKeyRow.get_text().trim());
        });
        apiGroup.add(apiKeyRow);

        const apiHostRow = new Adw.EntryRow({
            title: 'API Host',
        });
        apiHostRow.set_text(settings.get_string('api-host'));
        apiHostRow.connect('changed', () => {
            settings.set_string('api-host', apiHostRow.get_text().trim());
        });
        apiGroup.add(apiHostRow);

        return page;
    }

    _createAvatarThumbnail(avatarPath) {
        if (!avatarPath)
            return null;
        try {
            const pixbuf = GdkPixbuf.Pixbuf.new_from_file_at_scale(avatarPath, 32, 32, true);
            const texture = Gdk.Texture.new_for_pixbuf(pixbuf);
            const pic = new Gtk.Picture({
                paintable: texture,
                content_fit: Gtk.ContentFit.COVER,
                can_shrink: false,
                width_request: 32,
                height_request: 32,
                valign: Gtk.Align.CENTER,
                overflow: Gtk.Overflow.HIDDEN,
                css_classes: ['weather-prefs-avatar'],
            });
            return pic;
        } catch (e) {
            console.warn(`[Weather CN Prefs] Avatar load failed: ${e.message}`);
            return null;
        }
    }

    _getExampleLine(character) {
        try {
            const lines = character?.lines?.current?.default;
            return Array.isArray(lines) && lines.length > 0 ? lines[0] : '';
        } catch {
            return '';
        }
    }

    _httpGetText(session, cancellable, url, apiKey) {
        return new Promise((resolve, reject) => {
            const message = Soup.Message.new('GET', url);
            if (!message) {
                reject(new Error('无效请求地址'));
                return;
            }
            if (apiKey)
                message.get_request_headers().append('X-QW-Api-Key', apiKey);

            session.send_and_read_async(
                message,
                GLib.PRIORITY_DEFAULT,
                cancellable,
                (sess, res) => {
                    try {
                        const bytes = sess.send_and_read_finish(res);
                        const status = message.get_status();
                        if (status < 200 || status >= 300) {
                            reject(new Error(`HTTP ${status}`));
                            return;
                        }
                        const raw = bytes?.get_data();
                        if (!raw) {
                            reject(new Error('响应为空'));
                            return;
                        }
                        resolve(new TextDecoder('utf-8').decode(raw));
                    } catch (e) {
                        reject(e);
                    }
                }
            );
        });
    }

    _clearList(list) {
        let child = list.get_first_child();
        while (child) {
            const next = child.get_next_sibling();
            list.remove(child);
            child = next;
        }
    }

    _showMessage(list, msg) {
        this._clearList(list);
        list.append(new Adw.ActionRow({title: msg}));
    }

    _populateResults(list, locations, settings, onSelected) {
        this._clearList(list);
        for (const loc of locations) {
            const parts = [];
            if (loc.adm1 && loc.adm1 !== loc.name)
                parts.push(loc.adm1);
            if (loc.adm2 && loc.adm2 !== loc.adm1 && loc.adm2 !== loc.name)
                parts.push(loc.adm2);
            parts.push(loc.country || '中国');

            const row = new Adw.ActionRow({
                title: loc.name,
                subtitle: parts.join(' / '),
                activatable: true,
            });
            row.add_suffix(new Gtk.Label({
                label: loc.id,
                css_classes: ['dim-label'],
            }));

            row.connect('activated', () => {
                settings.set_string('city-lat', String(loc.lat || ''));
                settings.set_string('city-lon', String(loc.lon || ''));
                settings.set_string('city-name', String(loc.name || ''));
                settings.set_string('city-id', String(loc.id || ''));
                onSelected();
            });

            list.append(row);
        }
    }
}
