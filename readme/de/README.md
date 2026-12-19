<p align="center"><img src="../../docs/logo.png" width="120" alt="EasyTierLister"></p>
<h1 align="center">EasyTierLister</h1>
<p align="center">Tierlisten für Windows, macOS, Linux und Telegram</p>
<p align="center"><a href="../../README.md">English</a> · <a href="../../readme/ru/README.md">Русский</a> · <a href="../../readme/uk/README.md">Українська</a> · <a href="../../readme/kk/README.md">Қазақша</a> · <a href="../../readme/pl/README.md">Polski</a> · Deutsch · <a href="../../readme/cs/README.md">Čeština</a> · <a href="../../readme/sr/README.md">Српски</a> · <a href="../../readme/et/README.md">Eesti</a> · <a href="../../readme/es/README.md">Español</a> · <a href="../../readme/zh/README.md">中文</a> · <a href="../../readme/ja/README.md">日本語</a> · <a href="../../readme/ko/README.md">한국어</a> · <a href="../../readme/ar/README.md">العربية</a> · <a href="../../readme/tr/README.md">Türkçe</a> · <a href="../../readme/he/README.md">עברית</a></p>

<p align="center"><img src="../../docs/screenshots/board.png" alt="EasyTierLister"></p>

EasyTierLister ist eine App für Tierlisten: Songs, Filme, Spiele und alles andere. Die Windows-Version ist eine einzige Datei `EasyTierLister.exe`, nichts muss installiert werden.

- **Windows:** `EasyTierLister.exe` unter [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest) herunterladen. Windows 10 oder 11.
- **macOS und Linux:** Testversionen gibt es unter denselben [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest): `.dmg` für macOS (Intel und Apple Silicon), `.AppImage` oder `.deb` für Linux.
- **Telegram:** [@EasyTierLister_bot](https://t.me/EasyTierLister_bot) ist dieselbe App direkt in Telegram.
- **Synchronisierung:** Melde dich auf allen Geräten bei demselben Google Drive, Dropbox oder Yandex Disk an, dann sind deine Tierlisten überall gleich.

**Sprachen:** English, Русский, Українська, Қазақша, Polski, Deutsch, Čeština, Српски, Eesti, Español, 中文, 日本語, 한국어, العربية, Türkçe, עברית. Die App nutzt die Systemsprache; steht sie nicht auf der Liste, wird Englisch verwendet.

## Was sie kann

- Beliebig viele Boards, Stufenvorlagen und Farbpaletten. Boards lassen sich anheften und per Ziehen umsortieren.
- Strg+V fügt ein Bild, Links oder eine Liste von Namen ein. Karten und ganze Stufen lassen sich ziehen; ein Rechtsklick auf Karte, Stufe oder Board öffnet das Menü.
- Karten mit Klick, Strg oder Umschalt auswählen (am Handy mit „Mehrere auswählen“) und auf einmal verschieben, taggen, kopieren oder löschen.
- Jede Karte hat Beschreibung, Tags, Links, ein Bild und ein Datum. Titel und Cover von YouTube-, Spotify-, Steam-, SoundCloud- und Vimeo-Links werden automatisch ergänzt.
- Ein Link wird so zur Karte, wie du willst: Titel und Beschreibung setzt du aus Blöcken zusammen (Titel, Interpret, Album, Jahr und mehr), wie in Scratch.
- Jedes Board legt fest, was seine Karten zeigen: auf der Karte, nur innen oder gar nicht.
- Intelligenter Filter: `#tag`, `tier:S,A`, `has:link`, `rating>1100`, `year>2000`, `"Phrase"`, `-Wort`, `A | B` und Suche über alle Boards.
- Duelle: Elo-Wertung, „König des Hügels“ (nach Plätzen oder als K.-o.-Turnier) und das Kartenspiel „Durak“ gegen einen Bot oder einen Freund, mit einem Deck aus deiner Tierliste. Nach einem Duell lassen sich die Karten in Stufen einsortieren.
- Boards zusammenführen, Export als PNG und JSON, Synchronisierung über Google Drive, Dropbox, Yandex Disk oder einen beliebigen Ordner.

**Datenschutz.** Keine Werbung, keine Statistik. Tierlisten bleiben auf deinem Gerät und, wenn du dich anmeldest, im Ordner `EasyTierLister` in deinem Google Drive; die App sieht nur Dateien, die sie selbst erstellt hat. Bei Dropbox und Yandex Disk liegen sie nur im eigenen App-Ordner in der Cloud. Einstellungen → „Alle Daten löschen“ entfernt alles. Bei „Durak“ mit einem Freund laufen Züge und Deck nur über den Bot-Server, solange der Raum offen ist. In Telegram holt der Bot-Server die Daten von Spotify und Steam und schickt dem Dienst nur den Link. Die vollständige Erklärung steht in der App: Einstellungen → Datenschutz.

**Selbst bauen.** Führe `powershell -ExecutionPolicy Bypass -File launcher\build.ps1` aus. Nur Windows wird benötigt; das WebView2 SDK wird beim ersten Bauen von nuget.org geladen. Für die Google-Anmeldung in deinem Build lege das JSON eines OAuth-Clients vom Typ „Desktop app“ unter `launcher\google-client.json` ab und veröffentliche es nicht. Die App für macOS und Linux liegt in `desktop/` im Branch [`tauri`](https://github.com/AOHTAIINIA/EasyTierLister/tree/tauri) und wird von GitHub Actions mit Tauri gebaut.

| | |
| --- | --- |
| <img src="../../docs/screenshots/card.png" alt="Karte"> | <img src="../../docs/screenshots/battle.png" alt="Duell"> |
| <img src="../../docs/screenshots/light.png" alt="Helles Design"> | <img src="../../docs/screenshots/board.png" alt="Board"> |

## Codesignatur und Sicherheit

Releases baut GitHub Actions aus diesem Quellcode, und GitHub CodeQL prüft jede Änderung. Die exe ist noch nicht signiert, daher kann Windows SmartScreen „Der Computer wurde durch Windows geschützt“ anzeigen: klicke auf „Weitere Informationen“ und dann auf „Trotzdem ausführen“. Zum Prüfen vergleiche den SHA-256 der Datei mit der Zeile am Ende der Release-Notizen (PowerShell: `Get-FileHash EasyTierLister.exe`). Mehr: [Signaturrichtlinie](../../CODE_SIGNING_POLICY.md), [Sicherheit](../../SECURITY.md).

## Lizenz

MIT, siehe [LICENSE](../../LICENSE). Symbole außerhalb von Windows: [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) von Microsoft, MIT-Lizenz.
