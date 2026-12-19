<p align="center"><img src="../../docs/logo.png" width="120" alt="EasyTierLister"></p>
<h1 align="center">EasyTierLister</h1>
<p align="center">Listas de niveles para Windows, macOS, Linux y Telegram</p>
<p align="center"><a href="../../README.md">English</a> · <a href="../../readme/ru/README.md">Русский</a> · <a href="../../readme/uk/README.md">Українська</a> · <a href="../../readme/kk/README.md">Қазақша</a> · <a href="../../readme/pl/README.md">Polski</a> · <a href="../../readme/de/README.md">Deutsch</a> · <a href="../../readme/cs/README.md">Čeština</a> · <a href="../../readme/sr/README.md">Српски</a> · <a href="../../readme/et/README.md">Eesti</a> · Español · <a href="../../readme/zh/README.md">中文</a> · <a href="../../readme/ja/README.md">日本語</a> · <a href="../../readme/ko/README.md">한국어</a> · <a href="../../readme/ar/README.md">العربية</a> · <a href="../../readme/tr/README.md">Türkçe</a> · <a href="../../readme/he/README.md">עברית</a></p>

<p align="center"><img src="../../docs/screenshots/board.png" alt="EasyTierLister"></p>

EasyTierLister es una app de listas de niveles: canciones, películas, juegos y todo lo demás. La versión para Windows es un solo archivo `EasyTierLister.exe`, sin instalar nada.

- **Windows:** descarga `EasyTierLister.exe` en [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest). Windows 10 u 11.
- **macOS y Linux:** las versiones de prueba están en las mismas [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest): `.dmg` para macOS (Intel y Apple Silicon), `.AppImage` o `.deb` para Linux.
- **Telegram:** [@EasyTierLister_bot](https://t.me/EasyTierLister_bot) es la misma app dentro de Telegram.
- **Sincronización:** inicia sesión en el mismo Google Drive, Dropbox o Yandex Disk en todos tus dispositivos, y tus listas serán iguales en todas partes.

**Idiomas:** English, Русский, Українська, Қазақша, Polski, Deutsch, Čeština, Српски, Eesti, Español, 中文, 日本語, 한국어, العربية, Türkçe, עברית. La app usa el idioma del sistema; si no está en la lista, usa el inglés.

## Qué puede hacer

- Tableros sin límite, plantillas y paletas de niveles. Los tableros se pueden fijar y reordenar arrastrándolos.
- Ctrl+V pega una imagen, enlaces o una lista de nombres. Las tarjetas y los niveles enteros se arrastran; con clic derecho en una tarjeta, nivel o tablero se abre su menú.
- Selecciona tarjetas con un clic, Ctrl o Mayús (en el teléfono, con el botón «Seleccionar varias») y muévelas, etiquétalas, cópialas o elimínalas de una vez.
- Cada tarjeta tiene descripción, etiquetas, enlaces, imagen y fecha. Los títulos y portadas de los enlaces de YouTube, Spotify, Steam, SoundCloud y Vimeo se completan solos.
- Un enlace se convierte en tarjeta como tú quieras: el título y la descripción se arman con bloques (título, artista, álbum, año y más), como en Scratch.
- Cada tablero decide qué muestran sus tarjetas: en la tarjeta, solo dentro o nada.
- Filtro inteligente: `#etiqueta`, `tier:S,A`, `has:link`, `rating>1100`, `year>2000`, `"frase"`, `-palabra`, `A | B` y búsqueda en todos los tableros a la vez.
- Duelos: puntuación Elo, «Rey de la colina» (por puestos o como torneo eliminatorio) y el juego de cartas «Durak» contra un bot o un amigo, con una baraja hecha de tu lista. Tras un duelo, las tarjetas se pueden ordenar en niveles.
- Unir tableros, exportar a PNG y JSON, sincronizar con Google Drive, Dropbox, Yandex Disk o cualquier carpeta.

**Privacidad.** Sin anuncios ni estadísticas. Las listas se quedan en tu dispositivo y, si inicias sesión, en la carpeta `EasyTierLister` de tu Google Drive; la app solo ve los archivos que creó ella misma. Con Dropbox o Yandex Disk, se guardan solo en la carpeta propia de la app en la nube. Ajustes → «Eliminar todos los datos» lo borra todo. En «Durak» con un amigo, las jugadas y la baraja pasan por el servidor del bot solo mientras la sala está abierta. En Telegram, los datos de Spotify y Steam los obtiene el servidor del bot, que solo envía el enlace al servicio. La política completa está en la app: Ajustes → Privacidad.

**Compílalo tú.** Ejecuta `powershell -ExecutionPolicy Bypass -File launcher\build.ps1`. Solo hace falta Windows; el SDK de WebView2 se descarga de nuget.org en la primera compilación. Para iniciar sesión con Google en tu compilación, coloca el JSON de un cliente OAuth de tipo «Desktop app» en `launcher\google-client.json` y no lo publiques. La app para macOS y Linux está en `desktop/` en la rama [`tauri`](https://github.com/AOHTAIINIA/EasyTierLister/tree/tauri), y GitHub Actions la compila con Tauri.

| | |
| --- | --- |
| <img src="../../docs/screenshots/card.png" alt="Tarjeta"> | <img src="../../docs/screenshots/battle.png" alt="Duelo"> |
| <img src="../../docs/screenshots/light.png" alt="Tema claro"> | <img src="../../docs/screenshots/board.png" alt="Tablero"> |

## Firma de código y seguridad

Las versiones las compila GitHub Actions a partir de este código, y GitHub CodeQL revisa cada cambio. El exe aún no está firmado, así que Windows SmartScreen puede decir «Windows protegió su PC»: pulsa «Más información» y luego «Ejecutar de todas formas». Para comprobar el archivo, compara su SHA-256 con la línea al final de las notas de la versión (PowerShell: `Get-FileHash EasyTierLister.exe`). Más: [política de firma](../../CODE_SIGNING_POLICY.md), [seguridad](../../SECURITY.md).

## Licencia

MIT, consulta [LICENSE](../../LICENSE). Iconos fuera de Windows: [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) de Microsoft, licencia MIT.
