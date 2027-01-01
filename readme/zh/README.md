<p align="center"><img src="../../docs/logo.png" width="120" alt="EasyTierLister"></p>
<h1 align="center">EasyTierLister</h1>
<p align="center">适用于 Windows、macOS、Linux 和 Telegram 的等级列表</p>
<p align="center"><a href="../../README.md">English</a> · <a href="../../readme/cs/README.md">Čeština</a> · <a href="../../readme/de/README.md">Deutsch</a> · <a href="../../readme/et/README.md">Eesti</a> · <a href="../../readme/es/README.md">Español</a> · <a href="../../readme/pl/README.md">Polski</a> · <a href="../../readme/tr/README.md">Türkçe</a> · <a href="../../readme/kk/README.md">Қазақша</a> · <a href="../../readme/ru/README.md">Русский</a> · <a href="../../readme/sr/README.md">Српски</a> · <a href="../../readme/uk/README.md">Українська</a> · <a href="../../readme/he/README.md">עברית</a> · <a href="../../readme/ar/README.md">العربية</a> · <a href="../../readme/ko/README.md">한국어</a> · 中文 · <a href="../../readme/ja/README.md">日本語</a></p>

<p align="center"><img src="../../docs/screenshots/board.png" alt="EasyTierLister"></p>

EasyTierLister 是一款等级列表应用：歌曲、电影、游戏，什么都可以排。Windows 版只有一个 `EasyTierLister.exe` 文件，无需安装。

- **Windows：** 在 [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest) 下载 `EasyTierLister.exe`。需要 Windows 10 或 11。
- **macOS 和 Linux：** 测试版同样在 [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest) 中：macOS 用 `.dmg`（Intel 和 Apple Silicon），Linux 用 `.AppImage` 或 `.deb`。
- **Telegram：** [@EasyTierLister_bot](https://t.me/EasyTierLister_bot) 是同一个应用，直接在 Telegram 中使用。
- **同步：** 在所有设备上登录同一个 Google 云端硬盘、Dropbox 或 Yandex Disk，等级列表在各处保持一致。
- **更新：** 桌面版应用会在新版本发布时提醒你，并可以自动安装。

**语言：** English, Čeština, Deutsch, Eesti, Español, Polski, Türkçe, Қазақша, Русский, Српски, Українська, עברית, العربية, 한국어, 中文, 日本語。应用使用系统语言；如果不在列表中，则使用英语。

## 功能

- 看板数量不限，提供等级模板和配色。看板可以置顶，也可以拖动排序。
- Ctrl+V 可粘贴图片、链接或名称列表。卡片和整个等级都可以拖动；右键点击卡片、等级或看板会打开菜单。
- 单击、按住 Ctrl 或 Shift 选择卡片（手机上用“多选”按钮），然后一次性移动、加标签、复制或删除。
- 每张卡片都有描述、标签、链接、图片和日期。YouTube、Spotify、Steam、SoundCloud 和 Vimeo 链接的标题和封面会自动填写。
- 链接按你想要的方式变成卡片：标题和描述像 Scratch 一样用积木拼成（标题、艺人、专辑、年份等）。
- 每个看板自行决定卡片显示什么：显示在卡片上、只在卡片内部，或不显示。
- 智能筛选：`#标签`、`tier:S,A`、`has:link`、`rating>1100`、`year>2000`、`"短语"`、`-词`、`A | B`，还能同时搜索所有看板。
- 对决：Elo 评分、“山丘之王”（按名次或淘汰赛）以及纸牌游戏“傻瓜”，可与机器人或朋友对战，牌组来自你的等级列表。对决结束后可按结果把卡片分到各等级。
- 卡片图片可以按卡片形状裁剪。每个看板可选择卡片形状：方形、圆角、圆形、海报或宽幅。
- 可使用电脑上安装的任意字体，所有看板通用或每个看板单独设置。深色、浅色和 EDA 主题。
- 分段评分：边听歌曲边逐段评分，平均分决定它进入哪个等级。
- “新建看板”和“看板外观”窗口会实时预览效果：卡片形状、等级宽度、标签样式、背景、封面和名次编号。
- 盲评模式会隐藏已放入等级的内容，之前的评分不会影响新的评分。未分类的卡片可以逐张评分：点击等级或按数字键。评分时可以隐藏封面。已放入等级的卡片可以重新评分，且不显示原来的位置。
- 颜色：等级菜单里有 20 种现成颜色，还有带 HEX / RGB / HSL / HSV 代码和取色器的自定义颜色窗口。它会记住用过的颜色，并从上一次的颜色开始。
- 看板统计，按名称、年份或评分排序，随机卡片，以及查找重复的卡片。
- 把看板变成一张图片：选好背景和尺寸，保存，或直接复制到聊天里。
- 每天一次，以及每次替换数据之前，都会自动备份。任何一份都可以恢复。
- 快捷键：`1`-`9` 把鼠标下的卡片送进对应等级，方向键在卡片间移动，`F` 只留下看板，`?` 查看其余按键。
- 合并看板，导出 PNG 和 JSON，通过 Google 云端硬盘、Dropbox、Yandex Disk 或任意文件夹同步。

**隐私。** 没有广告，也没有统计。等级列表保存在你的设备上；登录后还会保存在你 Google 云端硬盘的 `EasyTierLister` 文件夹中，应用只能看到它自己创建的文件。使用 Dropbox 或 Yandex Disk 时，它们只保存在云端的应用专属文件夹中。设置 → “删除所有数据”会删除一切。与朋友玩“傻瓜”时，出牌和牌组只在房间开启期间经过机器人服务器。在 Telegram 中，Spotify 和 Steam 的信息由机器人服务器获取，它只把链接发给对应服务。完整政策见应用：设置 → 隐私。

**自行构建。** 运行 `powershell -ExecutionPolicy Bypass -File launcher\build.ps1`。只需要 Windows；首次构建时会从 nuget.org 下载 WebView2 SDK。若要在自己的版本中使用 Google 登录，请把“Desktop app”类型的 OAuth 客户端 JSON 放到 `launcher\google-client.json`，并且不要公开它。macOS 和 Linux 版位于 [`tauri`](https://github.com/AOHTAIINIA/EasyTierLister/tree/tauri) 分支的 `desktop/` 中，由 GitHub Actions 用 Tauri 构建。

| | |
| --- | --- |
| <img src="../../docs/screenshots/board.png" alt="看板"><br><sub>看板</sub> | <img src="../../docs/screenshots/light.png" alt="浅色主题"><br><sub>浅色主题</sub> |
| <img src="../../docs/screenshots/eda.png" alt="EDA 主题"><br><sub>EDA 主题</sub> | <img src="../../docs/screenshots/card.png" alt="卡片"><br><sub>卡片</sub> |
| <img src="../../docs/screenshots/blind.png" alt="盲评模式"><br><sub>盲评模式</sub> | <img src="../../docs/screenshots/rate.png" alt="一次一张卡片"><br><sub>一次一张卡片</sub> |
| <img src="../../docs/screenshots/newboard.png" alt="新建看板"><br><sub>新建看板</sub> | <img src="../../docs/screenshots/design.png" alt="看板外观"><br><sub>看板外观</sub> |
| <img src="../../docs/screenshots/colors.png" alt="等级颜色"><br><sub>等级颜色</sub> | <img src="../../docs/screenshots/mix.png" alt="颜色混合"><br><sub>颜色混合</sub> |
| <img src="../../docs/screenshots/picture.png" alt="看板图片"><br><sub>看板图片</sub> | <img src="../../docs/screenshots/stats.png" alt="看板统计"><br><sub>看板统计</sub> |
| <img src="../../docs/screenshots/crop.png" alt="裁剪图片"><br><sub>裁剪图片</sub> | <img src="../../docs/screenshots/links.png" alt="从链接生成卡片"><br><sub>从链接生成卡片</sub> |
| <img src="../../docs/screenshots/battle.png" alt="对决：排名"><br><sub>对决：排名</sub> | <img src="../../docs/screenshots/king.png" alt="山丘之王"><br><sub>山丘之王</sub> |
| <img src="../../docs/screenshots/segment.png" alt="分段评分"><br><sub>分段评分</sub> | <img src="../../docs/screenshots/durak.png" alt="傻瓜牌"><br><sub>傻瓜牌</sub> |
| <img src="../../docs/screenshots/search.png" alt="在所有看板中搜索"><br><sub>在所有看板中搜索</sub> | <img src="../../docs/screenshots/backups.png" alt="备份"><br><sub>备份</sub> |
| <img src="../../docs/screenshots/settings.png" alt="设置"><br><sub>设置</sub> | <img src="../../docs/screenshots/rtl.png" alt="希伯来语，从右到左"><br><sub>希伯来语，从右到左</sub> |

## 代码签名与安全

发布版本由 GitHub Actions 根据此源代码构建，每次更改都经过 GitHub CodeQL 检查。exe 目前尚未签名，因此 Windows SmartScreen 可能提示“Windows 已保护你的电脑”：点击“更多信息”，再点击“仍要运行”。要校验文件，请将它的 SHA-256 与发布说明最后一行比较（PowerShell：`Get-FileHash EasyTierLister.exe`）。详见：[签名政策](../../CODE_SIGNING_POLICY.md)、[安全](../../SECURITY.md)。

## 许可证

MIT，见 [LICENSE](../../LICENSE)。Windows 以外的图标：Microsoft 的 [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons)，MIT 许可证。
