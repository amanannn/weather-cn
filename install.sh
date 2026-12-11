#!/bin/bash
set -euo pipefail

EXTENSION_DIR="$HOME/.local/share/gnome-shell/extensions/weather-cn@amanannn"
EXTENSION_UUID="weather-cn@amanannn"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "🌤️  安装 Weather CN v2.0..."

mkdir -p "$EXTENSION_DIR"

echo "📦 复制扩展模块与资源..."
cp "$SCRIPT_DIR/extension.js" "$EXTENSION_DIR/"
cp "$SCRIPT_DIR/prefs.js" "$EXTENSION_DIR/"
cp "$SCRIPT_DIR/qweather.js" "$EXTENSION_DIR/"
cp "$SCRIPT_DIR/weatherIcons.js" "$EXTENSION_DIR/"
cp "$SCRIPT_DIR/characters.js" "$EXTENSION_DIR/"
cp "$SCRIPT_DIR/tempBar.js" "$EXTENSION_DIR/"
cp "$SCRIPT_DIR/metadata.json" "$EXTENSION_DIR/"
cp "$SCRIPT_DIR/stylesheet.css" "$EXTENSION_DIR/"

echo "🎭 同步角色配置..."
rm -rf "$EXTENSION_DIR/characters"
cp -r "$SCRIPT_DIR/characters" "$EXTENSION_DIR/"

echo "⚙️  编译 GSettings Schema..."
glib-compile-schemas --strict "$SCRIPT_DIR/schemas/"

mkdir -p "$EXTENSION_DIR/schemas"
cp "$SCRIPT_DIR/schemas/org.gnome.shell.extensions.weather-cn.gschema.xml" "$EXTENSION_DIR/schemas/"
glib-compile-schemas --strict "$EXTENSION_DIR/schemas/"

mkdir -p "$HOME/.local/share/glib-2.0/schemas"
cp "$SCRIPT_DIR/schemas/org.gnome.shell.extensions.weather-cn.gschema.xml" "$HOME/.local/share/glib-2.0/schemas/"
glib-compile-schemas --strict "$HOME/.local/share/glib-2.0/schemas/"

# 仅在未配置城市时写入默认值，保留已有用户配置
current_city=$(gsettings get org.gnome.shell.extensions.weather-cn city-id 2>/dev/null || true)
if [ "$current_city" = "''" ] || [ -z "$current_city" ]; then
    gsettings set org.gnome.shell.extensions.weather-cn city-id "101010100"
    gsettings set org.gnome.shell.extensions.weather-cn city-name "北京"
fi

echo "✅ 安装完成！"
echo ""
echo "📋 下一步："
echo "1. Wayland 下 GNOME Shell 会缓存已加载的扩展模块，请注销并重新登录后生效"
echo "2. 确保已启用扩展：gnome-extensions enable $EXTENSION_UUID"
echo "3. 可立即打开新版设置预览：gnome-extensions prefs $EXTENSION_UUID"
