<p align="center"><img src="../../docs/logo.png" width="120" alt="EasyTierLister"></p>
<h1 align="center">EasyTierLister</h1>
<p align="center">Listas de niveles para Windows, macOS, Linux y Telegram</p>
<p align="center"><a href="../../README.md">English</a> · <a href="../../readme/cs/README.md">Čeština</a> · <a href="../../readme/de/README.md">Deutsch</a> · <a href="../../readme/et/README.md">Eesti</a> · Español · <a href="../../readme/pl/README.md">Polski</a> · <a href="../../readme/tr/README.md">Türkçe</a> · <a href="../../readme/kk/README.md">Қазақша</a> · <a href="../../readme/ru/README.md">Русский</a> · <a href="../../readme/sr/README.md">Српски</a> · <a href="../../readme/uk/README.md">Українська</a> · <a href="../../readme/he/README.md">עברית</a> · <a href="../../readme/ar/README.md">العربية</a> · <a href="../../readme/ko/README.md">한국어</a> · <a href="../../readme/zh/README.md">中文</a> · <a href="../../readme/ja/README.md">日本語</a></p>

<p align="center"><img src="../../docs/screenshots/board.png" alt="EasyTierLister"></p>

EasyTierLister es una app de listas de niveles: canciones, películas, juegos y todo lo demás. La versión para Windows es un solo archivo `EasyTierLister.exe`, sin instalar nada.

- **Windows:** descarga `EasyTierLister.exe` en [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest). Windows 10 u 11.
- **macOS y Linux:** las versiones de prueba están en las mismas [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest): `.dmg` para macOS (Intel y Apple Silicon), `.AppImage` o `.deb` para Linux.
- **Telegram:** [@EasyTierLister_bot](https://t.me/EasyTierLister_bot) es la misma app dentro de Telegram.
- **Sincronización:** inicia sesión en el mismo Google Drive, Dropbox o Yandex Disk en todos tus dispositivos, y tus listas serán iguales en todas partes.
- **Actualizaciones:** la aplicación de escritorio avisa cuando sale una versión nueva y puede instalarla sola.

**Idiomas:** English, Čeština, Deutsch, Eesti, Español, Polski, Türkçe, Қазақша, Русский, Српски, Українська, עברית, العربية, 한국어, 中文, 日本語. La app usa el idioma del sistema; si no está en la lista, usa el inglés.

## Qué puede hacer

- Tableros sin límite, plantillas y paletas de niveles. Los tableros se pueden fijar y reordenar arrastrándolos.
- Ctrl+V pega una imagen, enlaces o una lista de nombres. Las tarjetas y los niveles enteros se arrastran; con clic derecho en una tarjeta, nivel o tablero se abre su menú.
- Selecciona tarjetas con un clic, Ctrl o Mayús (en el teléfono, con el botón «Seleccionar varias») y muévelas, etiquétalas, cópialas o elimínalas de una vez.
- Cada tarjeta tiene descripción, etiquetas, enlaces, imagen y fecha. Los títulos y portadas de los enlaces de YouTube, Spotify, Steam, SoundCloud y Vimeo se completan solos.
- Un enlace se convierte en tarjeta como tú quieras: el título y la descripción se arman con bloques (título, artista, álbum, año y más), como en Scratch.
- Cada tablero decide qué muestran sus tarjetas: en la tarjeta, solo dentro o nada.
- Filtro inteligente: `#etiqueta`, `tier:S,A`, `has:link`, `rating>1100`, `year>2000`, `"frase"`, `-palabra`, `A | B` y búsqueda en todos los tableros a la vez.
- Duelos: puntuación Elo, «Rey de la colina» (por puestos o como torneo eliminatorio) y el juego de cartas «Durak» contra un bot o un amigo, con una baraja hecha de tu lista. Tras un duelo, las tarjetas se pueden ordenar en niveles.
- La imagen de una tarjeta se puede recortar a la forma de las tarjetas. Cada tablero elige su forma: cuadrada, redondeada, círculo, póster o ancha.
- Cualquier fuente instalada en el ordenador, común para todos los tableros o propia de cada uno. Temas oscuro, claro y EDA.
- Valoración por fragmentos: escuchas una canción y la valoras fragmento a fragmento; la media la coloca en un nivel.
- Las ventanas «Nuevo tablero» y «Diseño del tablero» muestran al momento cómo quedará: forma de las tarjetas, ancho y rótulos de los niveles, fondo, portada y números de puesto.
- El modo a ciegas oculta lo que ya está en los niveles, así las notas anteriores no influyen en las nuevas. Las tarjetas sin clasificar se pueden puntuar de una en una: con un clic en el nivel o con los números. La portada se puede ocultar al puntuar. Las tarjetas que ya están en los niveles se pueden volver a valorar sin ver su lugar anterior.
- Colores: 20 listos en el menú del nivel y una ventana para tu propio color con código HEX / RGB / HSL / HSV y cuentagotas. Recuerda los colores usados y empieza por el último.
- Estadísticas del tablero, orden por título, año o puntuación, una tarjeta al azar y búsqueda de tarjetas repetidas.
- El tablero como imagen: elige el fondo y el tamaño, guárdala o cópiala directamente en un chat.
- Se hace una copia de seguridad una vez al día y antes de reemplazar los datos. Puedes recuperar cualquiera.
- Teclas: `1`-`9` envían la tarjeta bajo el puntero a un nivel, las flechas pasan de una tarjeta a otra, `F` deja solo el tablero, `?` muestra el resto.
- Unir tableros, exportar a PNG y JSON, sincronizar con Google Drive, Dropbox, Yandex Disk o cualquier carpeta.

**Privacidad.** Sin anuncios ni estadísticas. Las listas se quedan en tu dispositivo y, si inicias sesión, en la carpeta `EasyTierLister` de tu Google Drive; la app solo ve los archivos que creó ella misma. Con Dropbox o Yandex Disk, se guardan solo en la carpeta propia de la app en la nube. Ajustes → «Eliminar todos los datos» lo borra todo. En «Durak» con un amigo, las jugadas y la baraja pasan por el servidor del bot solo mientras la sala está abierta. En Telegram, los datos de Spotify y Steam los obtiene el servidor del bot, que solo envía el enlace al servicio. La política completa está en la app: Ajustes → Privacidad.

**Compílalo tú.** Ejecuta `powershell -ExecutionPolicy Bypass -File launcher\build.ps1`. Solo hace falta Windows; el SDK de WebView2 se descarga de nuget.org en la primera compilación. Para iniciar sesión con Google en tu compilación, coloca el JSON de un cliente OAuth de tipo «Desktop app» en `launcher\google-client.json` y no lo publiques. La app para macOS y Linux está en `desktop/` en la rama [`tauri`](https://github.com/AOHTAIINIA/EasyTierLister/tree/tauri), y GitHub Actions la compila con Tauri.

| | |
| --- | --- |
| <img src="../../docs/screenshots/board.png" alt="Tablero"><br><sub>Tablero</sub> | <img src="../../docs/screenshots/light.png" alt="Tema claro"><br><sub>Tema claro</sub> |
| <img src="../../docs/screenshots/eda.png" alt="Tema EDA"><br><sub>Tema EDA</sub> | <img src="../../docs/screenshots/card.png" alt="Tarjeta"><br><sub>Tarjeta</sub> |
| <img src="../../docs/screenshots/blind.png" alt="Modo a ciegas"><br><sub>Modo a ciegas</sub> | <img src="../../docs/screenshots/rate.png" alt="Una tarjeta a la vez"><br><sub>Una tarjeta a la vez</sub> |
| <img src="../../docs/screenshots/newboard.png" alt="Nuevo tablero"><br><sub>Nuevo tablero</sub> | <img src="../../docs/screenshots/design.png" alt="Diseño del tablero"><br><sub>Diseño del tablero</sub> |
| <img src="../../docs/screenshots/colors.png" alt="Color del nivel"><br><sub>Color del nivel</sub> | <img src="../../docs/screenshots/mix.png" alt="Mezcla de colores (tablero)"><br><sub>Mezcla de colores (tablero)</sub> |
| <img src="../../docs/screenshots/picture.png" alt="Imagen del tablero"><br><sub>Imagen del tablero</sub> | <img src="../../docs/screenshots/stats.png" alt="Estadísticas del tablero"><br><sub>Estadísticas del tablero</sub> |
| <img src="../../docs/screenshots/crop.png" alt="Recortar una imagen"><br><sub>Recortar una imagen</sub> | <img src="../../docs/screenshots/links.png" alt="Tarjeta desde un enlace"><br><sub>Tarjeta desde un enlace</sub> |
| <img src="../../docs/screenshots/battle.png" alt="Duelo: ranking"><br><sub>Duelo: ranking</sub> | <img src="../../docs/screenshots/king.png" alt="Rey de la colina"><br><sub>Rey de la colina</sub> |
| <img src="../../docs/screenshots/segment.png" alt="Valoración por fragmentos"><br><sub>Valoración por fragmentos</sub> | <img src="../../docs/screenshots/durak.png" alt="Durak"><br><sub>Durak</sub> |
| <img src="../../docs/screenshots/search.png" alt="Buscar en todos los tableros"><br><sub>Buscar en todos los tableros</sub> | <img src="../../docs/screenshots/backups.png" alt="Copias de seguridad"><br><sub>Copias de seguridad</sub> |
| <img src="../../docs/screenshots/settings.png" alt="Ajustes"><br><sub>Ajustes</sub> | <img src="../../docs/screenshots/rtl.png" alt="Hebreo, de derecha a izquierda"><br><sub>Hebreo, de derecha a izquierda</sub> |

## Firma de código y seguridad

Las versiones las compila GitHub Actions a partir de este código, y GitHub CodeQL revisa cada cambio. El exe aún no está firmado, así que Windows SmartScreen puede decir «Windows protegió su PC»: pulsa «Más información» y luego «Ejecutar de todas formas». Para comprobar el archivo, compara su SHA-256 con la línea al final de las notas de la versión (PowerShell: `Get-FileHash EasyTierLister.exe`). Más: [política de firma](../../CODE_SIGNING_POLICY.md), [seguridad](../../SECURITY.md).

## Licencia

MIT, consulta [LICENSE](../../LICENSE). Iconos fuera de Windows: [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) de Microsoft, licencia MIT.
