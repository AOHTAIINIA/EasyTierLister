<p align="center"><img src="docs/logo.png" width="120" alt="EasyTierLister"></p>
<h1 align="center">EasyTierLister</h1>
<p align="center">Tier lists for Windows and Telegram</p>
<p align="center"><a href="#english">English</a> · <a href="#русский">Русский</a></p>

<p align="center"><img src="docs/screenshots/board.png" alt="EasyTierLister"></p>

## English

EasyTierLister is a tier list app for songs, movies, games and anything else. The Windows version is a single `EasyTierLister.exe` file, nothing to install.

- **Windows:** download `EasyTierLister.exe` from [Releases](../../releases/latest). Windows 10 or 11.
- **Telegram:** [@EasyTierLister_bot](https://t.me/EasyTierLister_bot) is the same app inside Telegram.
- **Sync:** sign in with the same Google account on Windows and in Telegram, and your tier lists stay the same everywhere.

**Languages:** English, Русский, Українська, Қазақша, Polski, Deutsch, Čeština, Српски, Eesti, Español, 中文, 日本語, 한국어, العربية. The app uses your system language. If it is not on the list, English is used.

**What it can do**

- Any number of boards, tier templates and color palettes.
- Ctrl+V pastes an image, links or a list of names. Cards, files and whole tiers can be dragged around. Right-click a card or a tier for its menu.
- Select cards with a click, Ctrl or Shift, then move, tag, copy or delete them all at once.
- Each card has a “Why this place?” note, tags, links and an image. Titles and covers for YouTube, Spotify, SoundCloud and Vimeo links are filled in automatically. Spotify tracks also get the album and the release date.
- Card dates: year, month and year or the full date, Arabic or Roman numerals, sorting by year.
- Smart filter: `#tag`, `tier:S,A`, `has:link`, `site:spotify`, `rating>1100`, `"phrase"`, `-word`, `A | B`, `year>2000`. Search across all boards at once.
- Pinned boards, board order by dragging, board merging and PNG / JSON export.
- Battles: Elo ranking, King of the hill in two variants (places: positions are decided one by one; rounds: a knockout tournament where every pick and every tournament win add to the card's points) (every mode can either leave the board as it is or sort the cards into tiers by the results, with your own count for each tier; ties at tier boundaries get their own round for that place) and Durak, the card game against a bot (four levels) or a friend by room code, with a deck of 24 to 52 cards made from your tier list.
- Sync through Google Drive or any folder.

**Privacy.** No ads, no analytics. Tier lists stay on your device and, if you sign in, in the `EasyTierLister` folder of your own Google Drive. The app can only see the files it created. Settings → Delete all data removes everything, including the files on Google Drive. In Durak with a friend, moves, nicknames and the room creator's deck (card titles and small pictures) pass through the bot server and are kept in memory only while the room is open. In Telegram, Spotify track details are fetched by the bot server, which only sends the link to Spotify.

**Build it yourself.** Run `powershell -ExecutionPolicy Bypass -File launcher\build.ps1`. Only Windows is needed, the WebView2 SDK is downloaded from nuget.org on the first build. For Google sign-in in your own build, put a Google OAuth “Desktop app” client JSON at `launcher\google-client.json` and do not publish it.

| | |
| --- | --- |
| <img src="docs/screenshots/card.png" alt="Card"> | <img src="docs/screenshots/battle.png" alt="Battle"> |
| <img src="docs/screenshots/light.png" alt="Light theme"> | <img src="docs/screenshots/board.png" alt="Board"> |

## Русский

Приложение для тирлистов: песни, фильмы, игры и всё остальное. Версия для Windows состоит из одного файла `EasyTierLister.exe`, устанавливать ничего не нужно.

- **Windows:** скачайте `EasyTierLister.exe` в разделе [Releases](../../releases/latest). Нужен Windows 10 или 11.
- **Telegram:** [@EasyTierLister_bot](https://t.me/EasyTierLister_bot), то же приложение прямо в Telegram.
- **Синхронизация:** войдите в один и тот же аккаунт Google в программе и в Telegram, и тирлисты будут одинаковыми везде.

**Языки:** English, Русский, Українська, Қазақша, Polski, Deutsch, Čeština, Српски, Eesti, Español, 中文, 日本語, 한국어, العربية. Приложение берёт язык системы, а если его нет в списке, включает английский.

**Что умеет**

- Сколько угодно досок, шаблоны и палитры тиров.
- Ctrl+V вставляет картинку, ссылки или список названий. Карточки, файлы и целые тиры можно перетаскивать. По правой кнопке у карточки и тира есть меню.
- Карточки выделяются кликом, с Ctrl или Shift, и их можно разом переместить, пометить тегом, скопировать или удалить.
- У карточки есть поле «Почему это место?», теги, ссылки и картинка. Для YouTube, Spotify, SoundCloud и Vimeo название и обложка подтягиваются сами. У треков Spotify ещё альбом и дата выхода.
- Даты у карточек: год, месяц и год или полная дата, арабскими или римскими цифрами, сортировка по году.
- Умный фильтр: `#тег`, `tier:S,A`, `has:link`, `site:spotify`, `rating>1100`, `"фраза"`, `-слово`, `A | B`, `year>2000`. Поиск сразу по всем доскам.
- Закреплённые доски, порядок досок перетаскиванием, объединение досок, экспорт в PNG и JSON.
- Битвы: рейтинг Elo, «Царь горы» в двух вариантах (места: определяются по очереди; раунды: турнир на выбывание, где каждый выбор и каждая победа в турнире добавляют карточке очки) (каждый режим может не трогать доску или разложить карточки по тирам по итогам игры, сколько в каком тире, задаёте сами; спор на границе тиров решает отдельный раунд за место) и «Дурак» против бота четырёх уровней или друга по коду комнаты, колода от 24 до 52 карт из вашего тирлиста.
- Синхронизация через Google Диск или через любую папку.

**Конфиденциальность.** Рекламы и статистики нет. Тирлисты хранятся на вашем устройстве и, если вы вошли через Google, в папке `EasyTierLister` на вашем Google Диске. Приложение видит только те файлы, которые создало само. Настройки → «Удалить все данные» удаляет всё, включая файлы на Google Диске. В «Дураке» с другом ходы, никнеймы и колода создателя комнаты (названия и уменьшенные картинки карт) проходят через сервер бота и хранятся в его памяти, только пока открыта комната. В Telegram данные о треках Spotify запрашивает сервер бота, он отправляет Spotify только ссылку.

**Сборка.** Запустите `powershell -ExecutionPolicy Bypass -File launcher\build.ps1`. Нужен только Windows, WebView2 SDK скачается с nuget.org при первой сборке. Чтобы в своей сборке работал вход через Google, положите JSON клиента OAuth типа «Desktop app» в `launcher\google-client.json` и не публикуйте его.

## Code signing and security

Releases are built by GitHub Actions from this source code, and GitHub CodeQL checks every change. The exe is not code-signed yet, so Windows SmartScreen may say "Windows protected your PC": click More info, then Run anyway. To check the file, compare its SHA-256 with the line at the end of the release notes (PowerShell: `Get-FileHash EasyTierLister.exe`). See the [code signing policy](CODE_SIGNING_POLICY.md) and [SECURITY.md](SECURITY.md).

Сборки делает GitHub Actions из этого исходного кода, каждое изменение проверяет GitHub CodeQL. Exe пока не подписан, поэтому Windows SmartScreen может показать «Windows защитила ваш компьютер»: нажмите «Подробнее», затем «Выполнить в любом случае». Чтобы проверить файл, сравните его SHA-256 со строкой в конце описания релиза (PowerShell: `Get-FileHash EasyTierLister.exe`). Подробнее: [политика подписи](CODE_SIGNING_POLICY.md), [безопасность](SECURITY.md).

## License

MIT, see [LICENSE](LICENSE).

Icons outside Windows: [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) by Microsoft, MIT License (`app/css/icons.woff2`, built by `launcher/make-icons.py`).
