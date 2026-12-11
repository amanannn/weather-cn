# 🌤️ Weather CN — macOS Tahoe 极简美学 × 轻陪伴 (GNOME 45–51)

一个专为中国区优化的 GNOME Shell 天气扩展，使用和风天气数据源，采用 **macOS Tahoe 深色烟熏玻璃卡片** 视觉与 **可切换轻陪伴模式**。

## ✨ 核心特性

- **极简 28px 顶栏融合**：默认使用 `MacTahoe-dark` 单色线性气象符号 + 紧凑温度（如 `5°`），可选切回 18px 圆形角色头像；有官方气象预警时显示微型预警提示点。
- **macOS Tahoe 控制中心弹窗**：
  - **Hero 头部**：城市定位、今日最高/最低温、大号轻字重温度与柔和着色天气符号
  - **官方气象预警胶囊**（`/weatheralert/v1`）：自动抓取生效预警，点击可原地展开详情
  - **轻陪伴模式（Boutique ACG Stage）**：52×52 角色立绘框、专属称号/心情颜文字徽章、羁绊等级（`Lv.1`–`Lv.5`）、角色专属应援色点缀；融合实时天气/雾天/预警/空气质量/时段问候/穿衣/明日预言的情境对话卡片（连戳头像/台词还能触发隐藏彩蛋），点击立绘可秒开 9 角色快速切换坞；底栏一键切换纯净/轻陪伴模式
  - **6 格逐时预报**（`/v7/weather/24h`）：未来数小时气温与降水概率趋势
  - **2×2 磨砂数据宫格**：体感温度（含穿衣指数）、相对湿度（含能见度）、风向风力（含气压）、新版空气质量（`/airquality/v1` AQI 与首要污染物）
  - **5 日渐变温差条**（`/v7/weather/7d`）：Cairo 绘制度温差胶囊条与今日当前温度指示点，附日出/日落时间
- **Libadwaita 双分页设置**：外观与陪伴 / 城市与接口，支持即时城市搜索（同步缓存经纬度）与热联动。

## 🚀 安装

```bash
chmod +x install.sh
./install.sh
gnome-extensions enable weather-cn@amanannn
```

> Wayland 会话下 GNOME Shell 会缓存已加载的扩展模块，安装或更新后请**注销并重新登录**生效；设置面板可通过 `gnome-extensions prefs weather-cn@amanannn` 直接打开。

## 🔧 项目结构

```text
weather-cn@amanannn/
├── metadata.json          # 扩展元数据（支持 GNOME 45–51）
├── extension.js           # 顶栏指示器与弹窗卡片主逻辑
├── prefs.js               # Libadwaita 双分页设置界面
├── qweather.js            # 和风天气异步客户端（v7 + geo v2 + v1 AQI/预警）
├── weatherIcons.js        # MacTahoe/Adwaita 图标映射、温度转换与配色
├── characters.js          # 角色加载与轻陪伴台词逻辑
├── tempBar.js             # Cairo macOS 渐变温度区间条组件
├── stylesheet.css         # 深色烟熏玻璃样式表
├── characters/            # 预置角色 JSON 与头像
├── schemas/               # GSettings Schema
├── install.sh             # 部署与 Schema 编译脚本
└── uninstall.sh           # 卸载脚本
```

## 📄 许可证

GPL-3.0
