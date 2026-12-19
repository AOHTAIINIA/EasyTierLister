<p align="center"><img src="../../docs/logo.png" width="120" alt="EasyTierLister"></p>
<h1 align="center">EasyTierLister</h1>
<p align="center">Тірлісти для Windows, macOS, Linux і Telegram</p>
<p align="center"><a href="../../README.md">English</a> · <a href="../../readme/ru/README.md">Русский</a> · Українська · <a href="../../readme/kk/README.md">Қазақша</a> · <a href="../../readme/pl/README.md">Polski</a> · <a href="../../readme/de/README.md">Deutsch</a> · <a href="../../readme/cs/README.md">Čeština</a> · <a href="../../readme/sr/README.md">Српски</a> · <a href="../../readme/et/README.md">Eesti</a> · <a href="../../readme/es/README.md">Español</a> · <a href="../../readme/zh/README.md">中文</a> · <a href="../../readme/ja/README.md">日本語</a> · <a href="../../readme/ko/README.md">한국어</a> · <a href="../../readme/ar/README.md">العربية</a> · <a href="../../readme/tr/README.md">Türkçe</a> · <a href="../../readme/he/README.md">עברית</a></p>

<p align="center"><img src="../../docs/screenshots/board.png" alt="EasyTierLister"></p>

EasyTierLister - застосунок для тірлістів: пісні, фільми, ігри й усе інше. Версія для Windows - один файл `EasyTierLister.exe`, нічого встановлювати не треба.

- **Windows:** завантажте `EasyTierLister.exe` у розділі [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest). Потрібен Windows 10 або 11.
- **macOS і Linux:** тестові збірки там само, у [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest): `.dmg` для macOS (Intel і Apple Silicon), `.AppImage` або `.deb` для Linux.
- **Telegram:** [@EasyTierLister_bot](https://t.me/EasyTierLister_bot) - той самий застосунок прямо в Telegram.
- **Синхронізація:** увійдіть в один і той самий Google Диск, Dropbox або Яндекс Диск на всіх пристроях, і тірлісти будуть однаковими всюди.

**Мови:** English, Русский, Українська, Қазақша, Polski, Deutsch, Čeština, Српски, Eesti, Español, 中文, 日本語, 한국어, العربية, Türkçe, עברית. Застосунок бере мову системи, а якщо її немає в списку, вмикає англійську.

## Що вміє

- Скільки завгодно дошок, шаблони й палітри тірів. Дошки можна закріплювати й переставляти перетягуванням.
- Ctrl+V вставляє картинку, посилання або список назв. Картки й цілі тіри перетягуються, правою кнопкою на картці, тірі й дошці відкривається меню.
- Картки виділяються кліком, з Ctrl або Shift (на телефоні - кнопкою «Вибрати кілька»), і їх можна разом перемістити, позначити тегом, скопіювати або видалити.
- У картки є опис, теги, посилання, картинка й дата. Для YouTube, Spotify, Steam, SoundCloud і Vimeo назва й обкладинка підтягуються самі.
- Посилання стає карткою так, як ви хочете: назва й опис збираються з блоків (назва, виконавець, альбом, рік та інше), як у Scratch.
- Кожна дошка сама вирішує, що видно в карток: на картці, лише всередині або ніде.
- Розумний фільтр: `#тег`, `tier:S,A`, `has:link`, `rating>1100`, `year>2000`, `"фраза"`, `-слово`, `A | B` і пошук одразу по всіх дошках.
- Битви: рейтинг Elo, «Цар гори» (за місцями або турніром на вибування) і «Дурень» проти бота чи друга, колода збирається з вашого тірліста. За підсумками битви картки можна розкласти по тірах.
- Обʼєднання дошок, експорт у PNG і JSON, синхронізація через Google Диск, Dropbox, Яндекс Диск або будь-яку папку.

**Конфіденційність.** Реклами й статистики немає. Тірлісти зберігаються на вашому пристрої і, якщо ви увійшли через Google, у папці `EasyTierLister` на вашому Google Диску; застосунок бачить лише файли, які створив сам. З Dropbox і Яндекс Диском вони лежать лише в папці застосунку в хмарі. Налаштування → «Видалити всі дані» видаляє все. У «Дурні» з другом ходи й колода проходять через сервер бота, лише поки кімната відкрита. У Telegram дані про треки Spotify та ігри Steam запитує сервер бота, він надсилає сервісу лише посилання. Повна політика - у застосунку: Налаштування → Конфіденційність.

**Збирання.** Запустіть `powershell -ExecutionPolicy Bypass -File launcher\build.ps1`. Потрібен лише Windows, WebView2 SDK завантажиться з nuget.org під час першого збирання. Щоб у вашому збиранні працював вхід через Google, покладіть JSON клієнта OAuth типу «Desktop app» у `launcher\google-client.json` і не публікуйте його. Застосунок для macOS і Linux лежить у `desktop/` у гілці [`tauri`](https://github.com/AOHTAIINIA/EasyTierLister/tree/tauri), його збирає GitHub Actions за допомогою Tauri.

| | |
| --- | --- |
| <img src="../../docs/screenshots/card.png" alt="Картка"> | <img src="../../docs/screenshots/battle.png" alt="Битва"> |
| <img src="../../docs/screenshots/light.png" alt="Світла тема"> | <img src="../../docs/screenshots/board.png" alt="Дошка"> |

## Підпис коду й безпека

Збирання робить GitHub Actions із цього вихідного коду, кожну зміну перевіряє GitHub CodeQL. Exe поки не підписаний, тому Windows SmartScreen може показати «Windows захистила ваш компʼютер»: натисніть «Докладніше», потім «Усе одно запустити». Щоб перевірити файл, порівняйте його SHA-256 з рядком у кінці опису релізу (PowerShell: `Get-FileHash EasyTierLister.exe`). Докладніше: [політика підпису](../../CODE_SIGNING_POLICY.md), [безпека](../../SECURITY.md).

## Ліцензія

MIT, див. [LICENSE](../../LICENSE). Значки поза Windows: [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) від Microsoft, ліцензія MIT.
