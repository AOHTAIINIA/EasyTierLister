<p align="center"><img src="../../docs/logo.png" width="120" alt="EasyTierLister"></p>
<h1 align="center">EasyTierLister</h1>
<p align="center">Windows, macOS, Linux және Telegram үшін тирлистер</p>
<p align="center"><a href="../../README.md">English</a> · <a href="../../readme/ru/README.md">Русский</a> · <a href="../../readme/uk/README.md">Українська</a> · Қазақша · <a href="../../readme/pl/README.md">Polski</a> · <a href="../../readme/de/README.md">Deutsch</a> · <a href="../../readme/cs/README.md">Čeština</a> · <a href="../../readme/sr/README.md">Српски</a> · <a href="../../readme/et/README.md">Eesti</a> · <a href="../../readme/es/README.md">Español</a> · <a href="../../readme/zh/README.md">中文</a> · <a href="../../readme/ja/README.md">日本語</a> · <a href="../../readme/ko/README.md">한국어</a> · <a href="../../readme/ar/README.md">العربية</a> · <a href="../../readme/tr/README.md">Türkçe</a> · <a href="../../readme/he/README.md">עברית</a></p>

<p align="center"><img src="../../docs/screenshots/board.png" alt="EasyTierLister"></p>

EasyTierLister - әндер, фильмдер, ойындар және басқа да нәрселерге арналған тирлист қолданбасы. Windows нұсқасы - бір ғана `EasyTierLister.exe` файлы, ештеңе орнатудың қажеті жоқ.

- **Windows:** `EasyTierLister.exe` файлын [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest) бөлімінен жүктеп алыңыз. Windows 10 немесе 11 керек.
- **macOS және Linux:** сынақ нұсқалары сол [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest) бөлімінде: macOS үшін `.dmg` (Intel және Apple Silicon), Linux үшін `.AppImage` немесе `.deb`.
- **Telegram:** [@EasyTierLister_bot](https://t.me/EasyTierLister_bot) - сол қолданба тікелей Telegram ішінде.
- **Синхрондау:** барлық құрылғыда бір Google Диск, Dropbox немесе Яндекс Диск аккаунтына кіріңіз, сонда тирлистер барлық жерде бірдей болады.

**Тілдер:** English, Русский, Українська, Қазақша, Polski, Deutsch, Čeština, Српски, Eesti, Español, 中文, 日本語, 한국어, العربية, Türkçe, עברית. Қолданба жүйе тілін алады, ал ол тізімде болмаса, ағылшын тілін қосады.

## Не істей алады

- Қанша болса да тақта, деңгей үлгілері мен палитралары. Тақталарды бекітуге және сүйреп орнын ауыстыруға болады.
- Ctrl+V суретті, сілтемелерді немесе атаулар тізімін қояды. Карточкалар мен тұтас деңгейлер сүйреледі, карточка, деңгей мен тақтаны оң жақпен басқанда мәзір ашылады.
- Карточкалар басу арқылы, Ctrl немесе Shift-пен (телефонда - «Бірнешеуін таңдау» батырмасымен) белгіленеді, оларды бірден жылжытуға, тег қосуға, көшіруге немесе жоюға болады.
- Карточкада сипаттама, тегтер, сілтемелер, сурет және күн бар. YouTube, Spotify, Steam, SoundCloud және Vimeo сілтемелерінің атауы мен мұқабасы өздігінен толтырылады.
- Сілтеме карточкаға өзіңіз қалағандай айналады: атауы мен сипаттамасы Scratch-тағыдай блоктардан құралады (атауы, орындаушы, альбом, жыл және т.б.).
- Әр тақта карточкаларда не көрінетінін өзі шешеді: карточкада, тек ішінде немесе еш жерде.
- Ақылды сүзгі: `#тег`, `tier:S,A`, `has:link`, `rating>1100`, `year>2000`, `"сөз тіркесі"`, `-сөз`, `A | B` және барлық тақталардан бірден іздеу.
- Шайқастар: Elo рейтингі, «Тау патшасы» (орындар бойынша немесе жою турнирі) және бот не доспен «Ақымақ» карта ойыны, колода сіздің тирлистіңізден жиналады. Шайқас нәтижесімен карточкаларды деңгейлерге бөлуге болады.
- Тақталарды біріктіру, PNG және JSON экспорты, Google Диск, Dropbox, Яндекс Диск немесе кез келген қалта арқылы синхрондау.

**Құпиялылық.** Жарнама мен статистика жоқ. Тирлистер құрылғыңызда, ал Google арқылы кірсеңіз, Google Дискіңіздегі `EasyTierLister` қалтасында сақталады; қолданба тек өзі жасаған файлдарды көреді. Dropbox пен Яндекс Дискте олар тек бұлттағы қолданба қалтасында сақталады. Параметрлер → «Барлық деректерді жою» бәрін жояды. Доспен «Ақымақ» ойынында жүрістер мен колода тек бөлме ашық тұрғанда бот сервері арқылы өтеді. Telegram-да Spotify және Steam деректерін бот сервері сұрайды, ол сервиске тек сілтемені жібереді. Толық саясат қолданбада: Параметрлер → Құпиялылық.

**Құрастыру.** `powershell -ExecutionPolicy Bypass -File launcher\build.ps1` іске қосыңыз. Тек Windows керек, WebView2 SDK алғашқы құрастыруда nuget.org сайтынан жүктеледі. Өз құрастыруыңызда Google арқылы кіру жұмыс істеуі үшін «Desktop app» түріндегі OAuth клиентінің JSON файлын `launcher\google-client.json` ішіне салыңыз және оны жарияламаңыз. macOS пен Linux қолданбасы [`tauri`](https://github.com/AOHTAIINIA/EasyTierLister/tree/tauri) тармағындағы `desktop/` қалтасында, оны GitHub Actions Tauri арқылы жинайды.

| | |
| --- | --- |
| <img src="../../docs/screenshots/card.png" alt="Карточка"> | <img src="../../docs/screenshots/battle.png" alt="Шайқас"> |
| <img src="../../docs/screenshots/light.png" alt="Ашық тақырып"> | <img src="../../docs/screenshots/board.png" alt="Тақта"> |

## Кодқа қол қою және қауіпсіздік

Құрастыруларды GitHub Actions осы бастапқы кодтан жасайды, әр өзгерісті GitHub CodeQL тексереді. Exe әзірге қол қойылмаған, сондықтан Windows SmartScreen «Windows компьютеріңізді қорғады» деп көрсетуі мүмкін: «Толығырақ», содан кейін «Бәрібір іске қосу» батырмасын басыңыз. Файлды тексеру үшін оның SHA-256 мәнін релиз сипаттамасының соңындағы жолмен салыстырыңыз (PowerShell: `Get-FileHash EasyTierLister.exe`). Толығырақ: [қол қою саясаты](../../CODE_SIGNING_POLICY.md), [қауіпсіздік](../../SECURITY.md).

## Лицензия

MIT, [LICENSE](../../LICENSE) қараңыз. Windows-тан тыс белгішелер: Microsoft компаниясының [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons), MIT лицензиясы.
