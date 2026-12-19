<p align="center"><img src="../../docs/logo.png" width="120" alt="EasyTierLister"></p>
<h1 align="center">EasyTierLister</h1>
<p align="center">Windows・macOS・Linux・Telegram のティアリスト</p>
<p align="center"><a href="../../README.md">English</a> · <a href="../../readme/ru/README.md">Русский</a> · <a href="../../readme/uk/README.md">Українська</a> · <a href="../../readme/kk/README.md">Қазақша</a> · <a href="../../readme/pl/README.md">Polski</a> · <a href="../../readme/de/README.md">Deutsch</a> · <a href="../../readme/cs/README.md">Čeština</a> · <a href="../../readme/sr/README.md">Српски</a> · <a href="../../readme/et/README.md">Eesti</a> · <a href="../../readme/es/README.md">Español</a> · <a href="../../readme/zh/README.md">中文</a> · 日本語 · <a href="../../readme/ko/README.md">한국어</a> · <a href="../../readme/ar/README.md">العربية</a> · <a href="../../readme/tr/README.md">Türkçe</a> · <a href="../../readme/he/README.md">עברית</a></p>

<p align="center"><img src="../../docs/screenshots/board.png" alt="EasyTierLister"></p>

EasyTierLister は、曲、映画、ゲームなど何でもランク付けできるティアリストアプリです。Windows 版は `EasyTierLister.exe` ひとつだけで、インストールは不要です。

- **Windows：** [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest) から `EasyTierLister.exe` をダウンロード。Windows 10 または 11。
- **macOS と Linux：** テスト版も同じ [Releases](https://github.com/AOHTAIINIA/EasyTierLister/releases/latest) にあります。macOS は `.dmg`（Intel と Apple Silicon）、Linux は `.AppImage` または `.deb`。
- **Telegram：** [@EasyTierLister_bot](https://t.me/EasyTierLister_bot) は同じアプリを Telegram の中で使えます。
- **同期：** すべての端末で同じ Google ドライブ、Dropbox、Yandex Disk にログインすると、ティアリストがどこでも同じになります。

**言語：** English, Русский, Українська, Қазақша, Polski, Deutsch, Čeština, Српски, Eesti, Español, 中文, 日本語, 한국어, العربية, Türkçe, עברית。アプリはシステムの言語を使い、一覧にない場合は英語になります。

## できること

- ボードは無制限、ティアのテンプレートと配色つき。ボードは固定したり、ドラッグで並べ替えたりできます。
- Ctrl+V で画像、リンク、名前のリストを貼り付け。カードやティアごとドラッグでき、カード・ティア・ボードを右クリックするとメニューが開きます。
- クリック、Ctrl、Shift でカードを選び（スマホでは「複数選択」ボタン）、まとめて移動、タグ付け、コピー、削除ができます。
- カードには説明、タグ、リンク、画像、日付があります。YouTube、Spotify、Steam、SoundCloud、Vimeo のリンクはタイトルとカバーが自動で入ります。
- リンクを好きな形のカードにできます。タイトルと説明は Scratch のようにブロック（タイトル、アーティスト、アルバム、年など）で組み立てます。
- カードに何を表示するかはボードごとに選べます：カード上、カードの中だけ、表示しない。
- スマートフィルター：`#タグ`、`tier:S,A`、`has:link`、`rating>1100`、`year>2000`、`"フレーズ"`、`-単語`、`A | B`、すべてのボードの横断検索。
- 対決：Elo レーティング、「キング・オブ・ザ・ヒル」（順位決めまたはトーナメント）、ボットや友だちと遊べるカードゲーム「ドゥラーク」（デッキはあなたのティアリストから作成）。対決の結果でカードをティアに振り分けられます。
- ボードの統合、PNG と JSON への書き出し、Google ドライブ・Dropbox・Yandex Disk や任意のフォルダーでの同期。

**プライバシー。** 広告も統計もありません。ティアリストはあなたの端末に保存され、ログインした場合は Google ドライブの `EasyTierLister` フォルダーにも保存されます。アプリが見られるのは自分で作ったファイルだけです。Dropbox や Yandex Disk では、クラウド上のアプリ専用フォルダーにだけ保存されます。設定 →「すべてのデータを削除」ですべて消えます。友だちとの「ドゥラーク」では、手とデッキは部屋が開いている間だけボットのサーバーを通ります。Telegram では Spotify と Steam の情報をボットのサーバーが取得し、サービスにはリンクだけを送ります。詳しいポリシーはアプリ内：設定 → プライバシー。

**自分でビルド。** `powershell -ExecutionPolicy Bypass -File launcher\build.ps1` を実行します。必要なのは Windows だけで、初回ビルド時に WebView2 SDK を nuget.org から取得します。自分のビルドで Google ログインを使うには、「Desktop app」タイプの OAuth クライアント JSON を `launcher\google-client.json` に置き、公開しないでください。macOS と Linux 版は [`tauri`](https://github.com/AOHTAIINIA/EasyTierLister/tree/tauri) ブランチの `desktop/` にあり、GitHub Actions が Tauri でビルドします。

| | |
| --- | --- |
| <img src="../../docs/screenshots/card.png" alt="カード"> | <img src="../../docs/screenshots/battle.png" alt="対決"> |
| <img src="../../docs/screenshots/light.png" alt="ライトテーマ"> | <img src="../../docs/screenshots/board.png" alt="ボード"> |

## コード署名とセキュリティ

リリースはこのソースコードから GitHub Actions がビルドし、変更はすべて GitHub CodeQL がチェックします。exe はまだ署名されていないため、Windows SmartScreen が「Windows によって PC が保護されました」と表示することがあります。「詳細情報」をクリックしてから「実行」を押してください。ファイルを確認するには、SHA-256 をリリースノート最後の行と比べます（PowerShell：`Get-FileHash EasyTierLister.exe`）。詳しくは [署名ポリシー](../../CODE_SIGNING_POLICY.md)、[セキュリティ](../../SECURITY.md)。

## ライセンス

MIT、[LICENSE](../../LICENSE) を参照。Windows 以外のアイコン：Microsoft の [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons)、MIT ライセンス。
