<p align="center"><img src="docs/logo.png" width="120" alt="EasyTierLister"></p>
<h1 align="center">EasyTierLister</h1>
<p align="center">Tier lists for Windows, macOS, Linux and Telegram</p>
<p align="center">English · <a href="readme/ru/README.md">Русский</a> · <a href="readme/uk/README.md">Українська</a> · <a href="readme/kk/README.md">Қазақша</a> · <a href="readme/pl/README.md">Polski</a> · <a href="readme/de/README.md">Deutsch</a> · <a href="readme/cs/README.md">Čeština</a> · <a href="readme/sr/README.md">Српски</a> · <a href="readme/et/README.md">Eesti</a> · <a href="readme/es/README.md">Español</a> · <a href="readme/zh/README.md">中文</a> · <a href="readme/ja/README.md">日本語</a> · <a href="readme/ko/README.md">한국어</a> · <a href="readme/ar/README.md">العربية</a> · <a href="readme/tr/README.md">Türkçe</a> · <a href="readme/he/README.md">עברית</a></p>

<p align="center"><img src="docs/screenshots/board.png" alt="EasyTierLister"></p>

EasyTierLister is a tier list app for songs, movies, games and anything else. The Windows version is a single `EasyTierLister.exe` file, nothing to install.

- **Windows:** download `EasyTierLister.exe` from [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest). Windows 10 or 11.
- **macOS and Linux:** test builds are in the same [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest): `.dmg` for macOS (Intel and Apple Silicon), `.AppImage` or `.deb` for Linux.
- **Telegram:** [@EasyTierLister_bot](https://t.me/EasyTierLister_bot) is the same app inside Telegram.
- **Sync:** sign in to the same Google Drive, Dropbox or Yandex Disk account on every device, and your tier lists stay the same everywhere.

**Languages:** English, Русский, Українська, Қазақша, Polski, Deutsch, Čeština, Српски, Eesti, Español, 中文, 日本語, 한국어, العربية, Türkçe, עברית. The app uses your system language; if it is not on the list, English is used.

## What it can do

- Any number of boards, tier templates and color palettes. Pin boards and reorder them by dragging.
- Ctrl+V pastes an image, links or a list of names. Cards and whole tiers can be dragged; right-click a card, tier or board for its menu.
- Select cards with a click, Ctrl or Shift (on a phone: the “Select several” button) and move, tag, copy or delete them at once.
- Each card has a description, tags, links, an image and a date. Titles and covers for YouTube, Spotify, Steam, SoundCloud and Vimeo links are filled in automatically.
- A link becomes a card the way you want: put the title and description together from blocks (title, artist, album, year and more), like in Scratch.
- Each board chooses what its cards show: on the card, only inside the card, or nothing.
- Smart filter: `#tag`, `tier:S,A`, `has:link`, `rating>1100`, `year>2000`, `"phrase"`, `-word`, `A | B`, and search across all boards.
- Battles: Elo rating, King of the hill (by places or as a knockout tournament) and Durak, the card game against a bot or a friend, with a deck made from your tier list. A battle can sort the cards into tiers by its results.
- Board merging, PNG and JSON export, sync through Google Drive, Dropbox, Yandex Disk or any folder.

**Privacy.** No ads, no analytics. Tier lists stay on your device and, if you sign in, in the `EasyTierLister` folder of your own Google Drive; the app sees only the files it created. With Dropbox or Yandex Disk, they are kept only in the app’s own folder there. Settings → Delete all data removes everything. In Durak with a friend, moves and the deck pass through the bot server only while the room is open. In Telegram, Spotify and Steam details are fetched by the bot server, which sends the service only the link. The full policy is in the app: Settings → Privacy.

**Build it yourself.** Run `powershell -ExecutionPolicy Bypass -File launcher\build.ps1`. Only Windows is needed; the WebView2 SDK is downloaded from nuget.org on the first build. For Google sign-in in your own build, put a Google OAuth “Desktop app” client JSON at `launcher\google-client.json` and do not publish it. The macOS and Linux app lives in `desktop/` on the [`tauri`](https://github.com/AOHTAIINIA/EasyTierLister/tree/tauri) branch and is built with Tauri by GitHub Actions.

| | |
| --- | --- |
| <img src="docs/screenshots/card.png" alt="Card"> | <img src="docs/screenshots/battle.png" alt="Battle"> |
| <img src="docs/screenshots/light.png" alt="Light theme"> | <img src="docs/screenshots/board.png" alt="Board"> |

## Code signing and security

Releases are built by GitHub Actions from this source code, and GitHub CodeQL checks every change. The exe is not code-signed yet, so Windows SmartScreen may say “Windows protected your PC”: click “More info”, then “Run anyway”. To check the file, compare its SHA-256 with the line at the end of the release notes (PowerShell: `Get-FileHash EasyTierLister.exe`). See the [code signing policy](CODE_SIGNING_POLICY.md) and [security](SECURITY.md).

## License

MIT, see [LICENSE](LICENSE). Icons outside Windows: [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) by Microsoft, MIT License.
