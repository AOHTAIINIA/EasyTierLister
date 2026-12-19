<p align="center"><img src="../../docs/logo.png" width="120" alt="EasyTierLister"></p>
<h1 align="center">EasyTierLister</h1>
<p align="center">Tier listy pro Windows, macOS, Linux a Telegram</p>
<p align="center"><a href="../../README.md">English</a> · <a href="../../readme/ru/README.md">Русский</a> · <a href="../../readme/uk/README.md">Українська</a> · <a href="../../readme/kk/README.md">Қазақша</a> · <a href="../../readme/pl/README.md">Polski</a> · <a href="../../readme/de/README.md">Deutsch</a> · Čeština · <a href="../../readme/sr/README.md">Српски</a> · <a href="../../readme/et/README.md">Eesti</a> · <a href="../../readme/es/README.md">Español</a> · <a href="../../readme/zh/README.md">中文</a> · <a href="../../readme/ja/README.md">日本語</a> · <a href="../../readme/ko/README.md">한국어</a> · <a href="../../readme/ar/README.md">العربية</a> · <a href="../../readme/tr/README.md">Türkçe</a> · <a href="../../readme/he/README.md">עברית</a></p>

<p align="center"><img src="../../docs/screenshots/board.png" alt="EasyTierLister"></p>

EasyTierLister je aplikace na tier listy: písně, filmy, hry a cokoli dalšího. Verze pro Windows je jediný soubor `EasyTierLister.exe`, nic se neinstaluje.

- **Windows:** stáhni `EasyTierLister.exe` v sekci [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest). Potřebuješ Windows 10 nebo 11.
- **macOS a Linux:** testovací verze najdeš ve stejných [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest): `.dmg` pro macOS (Intel i Apple Silicon), `.AppImage` nebo `.deb` pro Linux.
- **Telegram:** [@EasyTierLister_bot](https://t.me/EasyTierLister_bot) je stejná aplikace přímo v Telegramu.
- **Synchronizace:** přihlas se na všech zařízeních ke stejnému Disku Google, Dropboxu nebo Yandex Disku a tier listy budou všude stejné.

**Jazyky:** English, Русский, Українська, Қазақша, Polski, Deutsch, Čeština, Српски, Eesti, Español, 中文, 日本語, 한국어, العربية, Türkçe, עברית. Aplikace použije jazyk systému, a pokud v seznamu není, zapne angličtinu.

## Co umí

- Libovolný počet nástěnek, šablony a palety úrovní. Nástěnky jde připnout a přesouvat přetažením.
- Ctrl+V vloží obrázek, odkazy nebo seznam názvů. Karty i celé úrovně jde přetahovat, pravé tlačítko na kartě, úrovni nebo nástěnce otevře nabídku.
- Karty vybereš kliknutím, s Ctrl nebo Shift (na telefonu tlačítkem „Vybrat více“) a můžeš je najednou přesunout, označit štítkem, zkopírovat nebo smazat.
- Každá karta má popis, štítky, odkazy, obrázek a datum. Názvy a obaly odkazů na YouTube, Spotify, Steam, SoundCloud a Vimeo se doplní samy.
- Odkaz se stane kartou přesně podle tebe: název a popis skládáš z bloků (název, interpret, album, rok a další), jako ve Scratchi.
- Každá nástěnka si sama určí, co je u karet vidět: na kartě, jen uvnitř, nebo nikde.
- Chytrý filtr: `#štítek`, `tier:S,A`, `has:link`, `rating>1100`, `year>2000`, `"fráze"`, `-slovo`, `A | B` a hledání na všech nástěnkách najednou.
- Souboje: hodnocení Elo, „Král kopce“ (podle míst nebo jako vyřazovací turnaj) a karetní hra „Durak“ proti botovi nebo kamarádovi s balíčkem z tvého tier listu. Po souboji jde karty rozdělit do úrovní.
- Slučování nástěnek, export do PNG a JSON, synchronizace přes Disk Google, Dropbox, Yandex Disk nebo libovolnou složku.

**Soukromí.** Žádné reklamy ani statistiky. Tier listy zůstávají ve tvém zařízení, a když se přihlásíš, i ve složce `EasyTierLister` na tvém Disku Google; aplikace vidí jen soubory, které sama vytvořila. V Dropboxu a Yandex Disku leží jen ve vlastní složce aplikace v cloudu. Nastavení → „Smazat všechna data“ odstraní vše. V „Durakovi“ s kamarádem jdou tahy a balíček přes server bota jen po dobu, kdy je místnost otevřená. V Telegramu údaje ze Spotify a Steamu získává server bota, který službě posílá jen odkaz. Celé zásady jsou v aplikaci: Nastavení → Soukromí.

**Vlastní sestavení.** Spusť `powershell -ExecutionPolicy Bypass -File launcher\build.ps1`. Stačí Windows, WebView2 SDK se stáhne z nuget.org při prvním sestavení. Aby ve tvém sestavení fungovalo přihlášení přes Google, vlož JSON klienta OAuth typu „Desktop app“ do `launcher\google-client.json` a nezveřejňuj ho. Aplikace pro macOS a Linux je v `desktop/` ve větvi [`tauri`](https://github.com/AOHTAIINIA/EasyTierLister/tree/tauri) a sestavuje ji GitHub Actions pomocí Tauri.

| | |
| --- | --- |
| <img src="../../docs/screenshots/card.png" alt="Karta"> | <img src="../../docs/screenshots/battle.png" alt="Souboj"> |
| <img src="../../docs/screenshots/light.png" alt="Světlý motiv"> | <img src="../../docs/screenshots/board.png" alt="Nástěnka"> |

## Podpis kódu a zabezpečení

Vydání sestavuje GitHub Actions z tohoto zdrojového kódu a každou změnu kontroluje GitHub CodeQL. Exe zatím není podepsaný, takže Windows SmartScreen může zobrazit „Systém Windows ochránil váš počítač“: klikni na „Další informace“ a potom na „Přesto spustit“. Pro kontrolu porovnej SHA-256 souboru s řádkem na konci popisu vydání (PowerShell: `Get-FileHash EasyTierLister.exe`). Více: [zásady podepisování](../../CODE_SIGNING_POLICY.md), [zabezpečení](../../SECURITY.md).

## Licence

MIT, viz [LICENSE](../../LICENSE). Ikony mimo Windows: [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) od Microsoftu, licence MIT.
