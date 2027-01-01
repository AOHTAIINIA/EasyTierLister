<p align="center"><img src="docs/logo.png" width="120" alt="EasyTierLister"></p>
<h1 align="center">EasyTierLister</h1>
<p align="center">Tier lists for Windows, macOS, Linux and Telegram</p>
<p align="center">English · <a href="readme/cs/README.md">Čeština</a> · <a href="readme/de/README.md">Deutsch</a> · <a href="readme/et/README.md">Eesti</a> · <a href="readme/es/README.md">Español</a> · <a href="readme/pl/README.md">Polski</a> · <a href="readme/tr/README.md">Türkçe</a> · <a href="readme/kk/README.md">Қазақша</a> · <a href="readme/ru/README.md">Русский</a> · <a href="readme/sr/README.md">Српски</a> · <a href="readme/uk/README.md">Українська</a> · <a href="readme/he/README.md">עברית</a> · <a href="readme/ar/README.md">العربية</a> · <a href="readme/ko/README.md">한국어</a> · <a href="readme/zh/README.md">中文</a> · <a href="readme/ja/README.md">日本語</a></p>

<p align="center"><img src="docs/screenshots/board.png" alt="EasyTierLister"></p>

EasyTierLister is a tier list app for songs, movies, games and anything else. The Windows version is a single `EasyTierLister.exe` file, nothing to install.

- **Windows:** download `EasyTierLister.exe` from [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest). Windows 10 or 11.
- **macOS and Linux:** test builds are in the same [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest): `.dmg` for macOS (Intel and Apple Silicon), `.AppImage` or `.deb` for Linux.
- **Telegram:** [@EasyTierLister_bot](https://t.me/EasyTierLister_bot) is the same app inside Telegram.
- **Sync:** sign in to the same Google Drive, Dropbox or Yandex Disk account on every device, and your tier lists stay the same everywhere.
- **Updates:** the desktop app tells you when a new version is out and can install it itself.

**Languages:** English, Čeština, Deutsch, Eesti, Español, Polski, Türkçe, Қазақша, Русский, Српски, Українська, עברית, العربية, 한국어, 中文, 日本語. The app uses your system language; if it is not on the list, English is used.

## What it can do

- Any number of boards, tier templates and color palettes. Pin boards and reorder them by dragging.
- Ctrl+V pastes an image, links or a list of names. Cards and whole tiers can be dragged; right-click a card, tier or board for its menu.
- Select cards with a click, Ctrl or Shift (on a phone: the “Select several” button) and move, tag, copy or delete them at once.
- Each card has a description, tags, links, an image and a date. Titles and covers for YouTube, Spotify, Steam, SoundCloud and Vimeo links are filled in automatically.
- A link becomes a card the way you want: put the title and description together from blocks (title, artist, album, year and more), like in Scratch.
- Each board chooses what its cards show: on the card, only inside the card, or nothing.
- Smart filter: `#tag`, `tier:S,A`, `has:link`, `rating>1100`, `year>2000`, `"phrase"`, `-word`, `A | B`, and search across all boards.
- Battles: Elo rating, King of the hill (by places or as a knockout tournament) and Durak, the card game against a bot or a friend, with a deck made from your tier list. A battle can sort the cards into tiers by its results.
- Crop a card picture to the shape of the cards. Each board picks its card shape: square, rounded, circle, poster or wide.
- Any font installed on the computer, for all boards or per board. Dark, light and EDA themes.
- Segment rating: listen to a track and rate it segment by segment; the average puts it into a tier.
- The New board and Board design windows show a live preview: card shape, tier width, labels, background, cover and place numbers.
- Blind mode hides what is already in the tiers, so past ratings do not affect new ones. Unsorted cards can be rated one at a time, with a click or the number keys. The cover can be hidden while rating. Cards already in the tiers can be rated again without showing their old place.
- Colors: 20 ready ones in the tier menu, and a window for your own color with a HEX / RGB / HSL / HSV code and an eyedropper. It remembers the colors you used and starts from the last one.
- Board statistics, sorting by title, year or rating, a random card and a search for duplicate cards.
- The board as a picture: choose the background and size, save it or copy it straight into a chat.
- A backup is made once a day and before anything replaces your data. Any of them can be restored.
- Keys: `1`-`9` send the card under the pointer to a tier, arrows move between cards, `F` leaves only the board, `?` shows the rest.
- Board merging, PNG and JSON export, sync through Google Drive, Dropbox, Yandex Disk or any folder.

**Privacy.** No ads, no analytics. Tier lists stay on your device and, if you sign in, in the `EasyTierLister` folder of your own Google Drive; the app sees only the files it created. With Dropbox or Yandex Disk, they are kept only in the app’s own folder there. Settings → Delete all data removes everything. In Durak with a friend, moves and the deck pass through the bot server only while the room is open. In Telegram, Spotify and Steam details are fetched by the bot server, which sends the service only the link. The full policy is in the app: Settings → Privacy.

**Build it yourself.** Run `powershell -ExecutionPolicy Bypass -File launcher\build.ps1`. Only Windows is needed; the WebView2 SDK is downloaded from nuget.org on the first build. For Google sign-in in your own build, put a Google OAuth “Desktop app” client JSON at `launcher\google-client.json` and do not publish it. The macOS and Linux app lives in `desktop/` on the [`tauri`](https://github.com/AOHTAIINIA/EasyTierLister/tree/tauri) branch and is built with Tauri by GitHub Actions.

| | |
| --- | --- |
| <img src="docs/screenshots/board.png" alt="Board"><br><sub>Board</sub> | <img src="docs/screenshots/light.png" alt="Light theme"><br><sub>Light theme</sub> |
| <img src="docs/screenshots/eda.png" alt="EDA theme"><br><sub>EDA theme</sub> | <img src="docs/screenshots/card.png" alt="Card"><br><sub>Card</sub> |
| <img src="docs/screenshots/blind.png" alt="Blind mode"><br><sub>Blind mode</sub> | <img src="docs/screenshots/rate.png" alt="One card at a time"><br><sub>One card at a time</sub> |
| <img src="docs/screenshots/newboard.png" alt="New board"><br><sub>New board</sub> | <img src="docs/screenshots/design.png" alt="Board design"><br><sub>Board design</sub> |
| <img src="docs/screenshots/colors.png" alt="Tier color"><br><sub>Tier color</sub> | <img src="docs/screenshots/mix.png" alt="Color mixing"><br><sub>Color mixing</sub> |
| <img src="docs/screenshots/picture.png" alt="Board picture"><br><sub>Board picture</sub> | <img src="docs/screenshots/stats.png" alt="Board statistics"><br><sub>Board statistics</sub> |
| <img src="docs/screenshots/crop.png" alt="Crop a picture"><br><sub>Crop a picture</sub> | <img src="docs/screenshots/links.png" alt="Card from a link"><br><sub>Card from a link</sub> |
| <img src="docs/screenshots/battle.png" alt="Ranking battle"><br><sub>Ranking battle</sub> | <img src="docs/screenshots/king.png" alt="King of the hill"><br><sub>King of the hill</sub> |
| <img src="docs/screenshots/segment.png" alt="Segment rating"><br><sub>Segment rating</sub> | <img src="docs/screenshots/durak.png" alt="Durak"><br><sub>Durak</sub> |
| <img src="docs/screenshots/search.png" alt="Search all boards"><br><sub>Search all boards</sub> | <img src="docs/screenshots/backups.png" alt="Backups"><br><sub>Backups</sub> |
| <img src="docs/screenshots/settings.png" alt="Settings"><br><sub>Settings</sub> | <img src="docs/screenshots/rtl.png" alt="Hebrew, right to left"><br><sub>Hebrew, right to left</sub> |

## Code signing and security

Releases are built by GitHub Actions from this source code, and GitHub CodeQL checks every change. The exe is not code-signed yet, so Windows SmartScreen may say “Windows protected your PC”: click “More info”, then “Run anyway”. To check the file, compare its SHA-256 with the line at the end of the release notes (PowerShell: `Get-FileHash EasyTierLister.exe`). See the [code signing policy](CODE_SIGNING_POLICY.md) and [security](SECURITY.md).

## License

MIT, see [LICENSE](LICENSE). Icons outside Windows: [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) by Microsoft, MIT License.
