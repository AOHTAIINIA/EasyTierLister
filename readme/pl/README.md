<p align="center"><img src="../../docs/logo.png" width="120" alt="EasyTierLister"></p>
<h1 align="center">EasyTierLister</h1>
<p align="center">Tier listy na Windows, macOS, Linux i w Telegramie</p>
<p align="center"><a href="../../README.md">English</a> · <a href="../../readme/ru/README.md">Русский</a> · <a href="../../readme/uk/README.md">Українська</a> · <a href="../../readme/kk/README.md">Қазақша</a> · Polski · <a href="../../readme/de/README.md">Deutsch</a> · <a href="../../readme/cs/README.md">Čeština</a> · <a href="../../readme/sr/README.md">Српски</a> · <a href="../../readme/et/README.md">Eesti</a> · <a href="../../readme/es/README.md">Español</a> · <a href="../../readme/zh/README.md">中文</a> · <a href="../../readme/ja/README.md">日本語</a> · <a href="../../readme/ko/README.md">한국어</a> · <a href="../../readme/ar/README.md">العربية</a> · <a href="../../readme/tr/README.md">Türkçe</a> · <a href="../../readme/he/README.md">עברית</a></p>

<p align="center"><img src="../../docs/screenshots/board.png" alt="EasyTierLister"></p>

EasyTierLister to aplikacja do tier list: piosenki, filmy, gry i wszystko inne. Wersja na Windows to jeden plik `EasyTierLister.exe`, niczego nie trzeba instalować.

- **Windows:** pobierz `EasyTierLister.exe` z sekcji [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest). Wymaga Windows 10 lub 11.
- **macOS i Linux:** wersje testowe są w tych samych [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest): `.dmg` dla macOS (Intel i Apple Silicon), `.AppImage` lub `.deb` dla Linuksa.
- **Telegram:** [@EasyTierLister_bot](https://t.me/EasyTierLister_bot) to ta sama aplikacja w Telegramie.
- **Synchronizacja:** zaloguj się na wszystkich urządzeniach do tego samego Dysku Google, Dropboxa lub Yandex Disk, a tier listy będą wszędzie takie same.

**Języki:** English, Русский, Українська, Қазақша, Polski, Deutsch, Čeština, Српски, Eesti, Español, 中文, 日本語, 한국어, العربية, Türkçe, עברית. Aplikacja używa języka systemu, a jeśli go nie ma na liście, włącza angielski.

## Co potrafi

- Dowolna liczba tablic, szablony i palety poziomów. Tablice można przypinać i przestawiać przeciąganiem.
- Ctrl+V wkleja obraz, linki lub listę nazw. Karty i całe poziomy można przeciągać, a prawy klik na karcie, poziomie lub tablicy otwiera menu.
- Karty zaznaczasz kliknięciem, z Ctrl lub Shift (na telefonie przyciskiem „Zaznacz kilka”) i możesz je naraz przenieść, otagować, skopiować lub usunąć.
- Każda karta ma opis, tagi, linki, obraz i datę. Tytuły i okładki linków do YouTube, Spotify, Steam, SoundCloud i Vimeo uzupełniają się same.
- Link staje się kartą tak, jak chcesz: tytuł i opis składasz z bloków (tytuł, wykonawca, album, rok i inne), jak w Scratchu.
- Każda tablica sama decyduje, co widać przy kartach: na karcie, tylko w środku albo nigdzie.
- Inteligentny filtr: `#tag`, `tier:S,A`, `has:link`, `rating>1100`, `year>2000`, `"fraza"`, `-słowo`, `A | B` oraz wyszukiwanie we wszystkich tablicach naraz.
- Bitwy: ranking Elo, „Król wzgórza” (według miejsc albo jako turniej pucharowy) i karciany „Dureń” przeciw botowi lub znajomemu, z talią z twojej tier listy. Po bitwie karty można rozłożyć na poziomy.
- Łączenie tablic, eksport do PNG i JSON, synchronizacja przez Dysk Google, Dropbox, Yandex Disk lub dowolny folder.

**Prywatność.** Bez reklam i statystyk. Tier listy zostają na twoim urządzeniu, a jeśli się zalogujesz, w folderze `EasyTierLister` na twoim Dysku Google; aplikacja widzi tylko pliki, które sama utworzyła. W Dropboxie i Yandex Disk leżą tylko w folderze aplikacji w chmurze. Ustawienia → „Usuń wszystkie dane” usuwa wszystko. W „Durniu” ze znajomym ruchy i talia przechodzą przez serwer bota tylko wtedy, gdy pokój jest otwarty. W Telegramie dane ze Spotify i Steam pobiera serwer bota, który wysyła do serwisu tylko link. Pełna polityka jest w aplikacji: Ustawienia → Prywatność.

**Samodzielna kompilacja.** Uruchom `powershell -ExecutionPolicy Bypass -File launcher\build.ps1`. Potrzebny jest tylko Windows, a WebView2 SDK pobierze się z nuget.org przy pierwszej kompilacji. Aby logowanie Google działało w twojej wersji, umieść JSON klienta OAuth typu „Desktop app” w `launcher\google-client.json` i nie publikuj go. Aplikacja na macOS i Linuksa jest w `desktop/` na gałęzi [`tauri`](https://github.com/AOHTAIINIA/EasyTierLister/tree/tauri), buduje ją GitHub Actions za pomocą Tauri.

| | |
| --- | --- |
| <img src="../../docs/screenshots/card.png" alt="Karta"> | <img src="../../docs/screenshots/battle.png" alt="Bitwa"> |
| <img src="../../docs/screenshots/light.png" alt="Jasny motyw"> | <img src="../../docs/screenshots/board.png" alt="Tablica"> |

## Podpis kodu i bezpieczeństwo

Wydania buduje GitHub Actions z tego kodu źródłowego, a GitHub CodeQL sprawdza każdą zmianę. Plik exe nie jest jeszcze podpisany, więc Windows SmartScreen może wyświetlić „System Windows ochronił ten komputer”: kliknij „Więcej informacji”, a potem „Uruchom mimo to”. Aby sprawdzić plik, porównaj jego SHA-256 z wierszem na końcu opisu wydania (PowerShell: `Get-FileHash EasyTierLister.exe`). Więcej: [zasady podpisywania](../../CODE_SIGNING_POLICY.md), [bezpieczeństwo](../../SECURITY.md).

## Licencja

MIT, zobacz [LICENSE](../../LICENSE). Ikony poza Windows: [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) od Microsoft, licencja MIT.
