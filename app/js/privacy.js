'use strict';

const Privacy = (() => {
  const REPO = 'https://github.com/AOHTAIINIA/EasyTierLister';
  const PERM = 'https://myaccount.google.com/permissions';

  const T = {
    ru: {
      title: 'Политика конфиденциальности',
      updated: 'Обновлено 4 декабря 2026 г.',
      s: [
        ['Коротко', 'EasyTierLister не показывает рекламу, не собирает статистику и не продаёт данные. Своего сервера для хранения тирлистов у приложения нет.'],
        ['Где хранятся тирлисты', 'Доски, карточки, описания, теги и картинки хранятся на вашем устройстве. Если вы выбрали папку на диске, копия сохраняется в неё. Если вы вошли через Google, копия сохраняется в папку «EasyTierLister» на вашем Google Диске.'],
        ['Доступ к Google', 'Приложение просит только доступ drive.file. Это значит, что оно видит лишь файлы, которые создало само. Остальные файлы на вашем Диске ему недоступны. Адрес почты нужен только для того, чтобы показать вам, какой аккаунт подключён. В программе для Windows ключ входа хранится на вашем компьютере в зашифрованном виде.'],
        ['Telegram-бот', 'Чтобы мини-приложение могло работать с Google Диском, сервер бота хранит ваш Telegram ID, адрес Google-почты и зашифрованный ключ доступа. Тирлисты через сервер не проходят: приложение работает с Google Диском напрямую. Бот не пишет адрес почты в чат.'],
        ['Игра с другом', 'В «Дураке» с другом через сервер бота проходят ходы, никнеймы и колода того, кто создал комнату (названия и уменьшенные картинки карт). Они хранятся только в памяти сервера и удаляются вместе с комнатой: когда игрок выходит, после 15 минут без активности и не позже чем через 3 часа.'],
        ['Ссылки и обложки', 'Когда вы добавляете ссылку на YouTube, Spotify, Steam, SoundCloud или Vimeo, приложение спрашивает у этого сервиса название и обложку. Сервис получает только эту ссылку. В Telegram данные о треке Spotify (исполнитель, альбом, год) запрашивает сервер бота: он отправляет Spotify только ссылку и ненадолго держит ответ в памяти. Так же сервер бота узнаёт название и дату выхода игры по ссылке на Steam.'],
        ['Как удалить данные', 'В приложении: Настройки, затем «Удалить все данные». В Telegram: команда /forget. Доступ можно отозвать и на странице ' + PERM + '. Файлы на Google Диске остаются вашими: если они не нужны, удалите папку «EasyTierLister». На компьютере данные приложения лежат в папке %LOCALAPPDATA%\\TierListApp.'],
        ['Исходный код', 'Код приложения открыт, его можно проверить самому: ' + REPO],
      ],
    },
    en: {
      title: 'Privacy policy',
      updated: 'Updated December 4, 2026.',
      s: [
        ['In short', 'EasyTierLister shows no ads, collects no analytics and does not sell data. The app has no server of its own for storing tier lists.'],
        ['Where tier lists are stored', 'Boards, cards, notes, tags and images are stored on your device. If you picked a folder on disk, a copy is saved there. If you signed in with Google, a copy is saved to the “EasyTierLister” folder on your Google Drive.'],
        ['Google access', 'The app only asks for the drive.file scope. This means it can only see files it created itself. Other files on your Drive are not available to it. Your email address is only used to show which account is connected. In the Windows app, the sign-in key is stored on your computer in encrypted form.'],
        ['Telegram bot', 'So that the Mini App can work with Google Drive, the bot server stores your Telegram ID, your Google email address and an encrypted access key. Tier lists do not pass through the server: the app talks to Google Drive directly. The bot does not post your email address in the chat.'],
        ['Playing with a friend', 'In Durak with a friend, moves, nicknames and the deck of the player who created the room (card titles and small copies of the pictures) pass through the bot server. They are kept only in its memory and are deleted together with the room: when a player leaves, after 15 minutes of inactivity, and at most after 3 hours.'],
        ['Links and covers', 'When you add a YouTube, Spotify, Steam, SoundCloud or Vimeo link, the app asks that service for the title and cover. The service only receives that link. In Telegram, Spotify track details (artist, album, year) are fetched by the bot server: it only sends the link to Spotify and keeps the answer in memory for a short time. The bot server fetches the title and release date of a Steam game from its link the same way.'],
        ['Deleting your data', 'In the app: Settings, then “Delete all data”. In Telegram: the /forget command. You can also revoke access at ' + PERM + '. Files on Google Drive stay yours: if you don\'t need them, delete the “EasyTierLister” folder. On a computer, app data is kept in %LOCALAPPDATA%\\TierListApp.'],
        ['Source code', 'The app is open source, you can check it yourself: ' + REPO],
      ],
    },
    es: {
      title: 'Política de privacidad',
      updated: 'Actualizado el 4 de diciembre de 2026.',
      s: [
        ['En pocas palabras', 'EasyTierLister no muestra anuncios, no recoge estadísticas y no vende datos. La app no tiene servidor propio para guardar listas.'],
        ['Dónde se guardan las listas', 'Tableros, tarjetas, notas, etiquetas e imágenes se guardan en tu dispositivo. Si elegiste una carpeta en el disco, se guarda una copia allí. Si iniciaste sesión con Google, se guarda una copia en la carpeta «EasyTierLister» de tu Google Drive.'],
        ['Acceso a Google', 'La app solo pide el permiso drive.file. Es decir, solo ve los archivos que ella misma creó. El resto de archivos de tu Drive no le son accesibles. Tu correo solo se usa para mostrar qué cuenta está conectada. En la app para Windows, la clave de acceso se guarda cifrada en tu ordenador.'],
        ['Bot de Telegram', 'Para que la Mini App funcione con Google Drive, el servidor del bot guarda tu ID de Telegram, tu correo de Google y una clave de acceso cifrada. Las listas no pasan por el servidor: la app trabaja con Google Drive directamente. El bot no escribe tu correo en el chat.'],
        ['Jugar con un amigo', 'En Durak con un amigo, las jugadas, los apodos y la baraja de quien creó la sala (nombres y copias reducidas de las imágenes) pasan por el servidor del bot. Solo se guardan en su memoria y se borran junto con la sala: cuando un jugador sale, tras 15 minutos sin actividad y como máximo a las 3 horas.'],
        ['Enlaces y portadas', 'Cuando añades un enlace de YouTube, Spotify, Steam, SoundCloud o Vimeo, la app pide a ese servicio el título y la portada. El servicio solo recibe ese enlace. En Telegram, los datos de una canción de Spotify (artista, álbum, año) los pide el servidor del bot: solo envía el enlace a Spotify y guarda la respuesta en memoria por poco tiempo. Del mismo modo, el servidor del bot obtiene el nombre y la fecha de salida de un juego a partir de su enlace de Steam.'],
        ['Cómo borrar tus datos', 'En la app: Ajustes, luego «Borrar todos los datos». En Telegram: el comando /forget. También puedes revocar el acceso en ' + PERM + '. Los archivos de Google Drive siguen siendo tuyos: si no los necesitas, borra la carpeta «EasyTierLister». En el ordenador, los datos de la app están en %LOCALAPPDATA%\\TierListApp.'],
        ['Código fuente', 'El código de la app es abierto, puedes revisarlo tú mismo: ' + REPO],
      ],
    },
    zh: {
      title: '隐私政策',
      updated: '更新于 2026 年 12 月 4 日。',
      s: [
        ['简要说明', 'EasyTierLister 不展示广告，不收集统计数据，也不出售数据。应用没有用来存放等级列表的服务器。'],
        ['等级列表存放在哪里', '看板、卡片、说明、标签和图片保存在你的设备上。如果你选择了磁盘文件夹，会在那里保存一份副本。如果你用 Google 登录，会在你的 Google 云端硬盘的「EasyTierLister」文件夹中保存一份副本。'],
        ['Google 访问权限', '应用只申请 drive.file 权限，也就是只能看到它自己创建的文件，你云端硬盘里的其他文件它都看不到。邮箱地址只用于显示当前连接的是哪个账号。Windows 版的登录密钥以加密形式保存在你的电脑上。'],
        ['Telegram 机器人', '为了让小程序能使用 Google 云端硬盘，机器人服务器会保存你的 Telegram ID、Google 邮箱和加密的访问密钥。等级列表不经过服务器，应用直接与 Google 云端硬盘通信。机器人不会在聊天中发送你的邮箱地址。'],
        ['与朋友对战', '与朋友玩傻瓜牌时，出牌、昵称以及创建房间者的牌组（卡牌名称和缩小的图片）会经过机器人服务器。这些数据只保存在服务器内存中，并随房间一起删除：玩家离开时、15 分钟无操作后，最迟 3 小时后。'],
        ['链接和封面', '当你添加 YouTube、Spotify、Steam、SoundCloud 或 Vimeo 链接时，应用会向该服务获取标题和封面。该服务只会收到这个链接。在 Telegram 中，Spotify 曲目信息（艺人、专辑、年份）由机器人服务器获取：它只把链接发给 Spotify，并在内存中短暂保存结果。机器人服务器也会以同样方式根据 Steam 链接获取游戏名称和发行日期。'],
        ['如何删除数据', '在应用中：设置，然后「删除所有数据」。在 Telegram 中：发送 /forget。也可以在 ' + PERM + ' 撤销访问权限。云端硬盘里的文件仍归你所有，不需要的话删除「EasyTierLister」文件夹即可。电脑上的应用数据位于 %LOCALAPPDATA%\\TierListApp。'],
        ['源代码', '应用代码是开源的，你可以自己查看：' + REPO],
      ],
    },
    ja: {
      title: 'プライバシーポリシー',
      updated: '2026年12月4日更新。',
      s: [
        ['概要', 'EasyTierLister は広告を表示せず、統計を集めず、データを販売しません。ティアリストを保存するための独自サーバーはありません。'],
        ['ティアリストの保存場所', 'ボード、カード、メモ、タグ、画像はお使いのデバイスに保存されます。ディスク上のフォルダーを選んだ場合は、そこにコピーが保存されます。Google でログインした場合は、Google ドライブの「EasyTierLister」フォルダーにコピーが保存されます。'],
        ['Google へのアクセス', 'アプリが求めるのは drive.file の権限だけです。つまり、アプリ自身が作成したファイルしか見られません。ドライブ上のほかのファイルにはアクセスできません。メールアドレスは、どのアカウントが接続されているかを表示するためだけに使います。Windows 版では、ログイン用のキーはお使いのパソコンに暗号化して保存されます。'],
        ['Telegram ボット', 'ミニアプリが Google ドライブを使えるように、ボットのサーバーは Telegram ID、Google のメールアドレス、暗号化したアクセスキーを保存します。ティアリストはサーバーを経由せず、アプリが Google ドライブと直接やり取りします。ボットがチャットにメールアドレスを送ることはありません。'],
        ['友だちと対戦', '友だちとのドゥラークでは、手、ニックネーム、ルームを作った人のデッキ（カード名と縮小画像）がボットのサーバーを経由します。これらはサーバーのメモリにだけ保存され、ルームと一緒に削除されます。プレイヤーが退出したとき、15 分間操作がないとき、遅くとも 3 時間後です。'],
        ['リンクとカバー画像', 'YouTube、Spotify、Steam、SoundCloud、Vimeo のリンクを追加すると、アプリはそのサービスにタイトルとカバー画像を問い合わせます。サービスに送られるのはそのリンクだけです。Telegram では、Spotify の曲情報（アーティスト、アルバム、年）をボットのサーバーが取得します。Spotify に送るのはリンクだけで、結果は短時間メモリに保持されます。Steam のリンクからも同じようにボットのサーバーがゲーム名と発売日を取得します。'],
        ['データの削除', 'アプリでは「設定」から「すべてのデータを削除」。Telegram では /forget コマンド。' + PERM + ' でアクセスを取り消すこともできます。Google ドライブのファイルはあなたのものです。不要なら「EasyTierLister」フォルダーを削除してください。パソコン上のアプリデータは %LOCALAPPDATA%\\TierListApp にあります。'],
        ['ソースコード', 'アプリのコードは公開されているので、ご自身で確認できます：' + REPO],
      ],
    },
    ar: {
      title: 'سياسة الخصوصية',
      updated: 'حُدّثت في 4 ديسمبر 2026.',
      s: [
        ['باختصار', 'لا يعرض EasyTierLister إعلانات، ولا يجمع إحصاءات، ولا يبيع البيانات. ليس للتطبيق خادم خاص لتخزين قوائمك.'],
        ['أين تُحفظ القوائم', 'تُحفظ اللوحات والبطاقات والملاحظات والوسوم والصور على جهازك. إن اخترت مجلدًا على القرص فتُحفظ نسخة فيه. وإن سجّلت الدخول بحساب Google فتُحفظ نسخة في مجلد «EasyTierLister» على Google Drive الخاص بك.'],
        ['الوصول إلى Google', 'يطلب التطبيق صلاحية drive.file فقط، أي أنه يرى الملفات التي أنشأها بنفسه فقط، ولا يصل إلى بقية ملفاتك على Drive. يُستخدم بريدك الإلكتروني فقط لإظهار الحساب المتصل. في برنامج Windows يُحفظ مفتاح الدخول على جهازك بشكل مشفّر.'],
        ['بوت Telegram', 'لكي يعمل التطبيق المصغّر مع Google Drive، يحفظ خادم البوت معرّفك في Telegram وبريدك في Google ومفتاح وصول مشفّرًا. القوائم لا تمر عبر الخادم: التطبيق يتواصل مع Google Drive مباشرة. لا يرسل البوت بريدك الإلكتروني في المحادثة.'],
        ['اللعب مع صديق', 'في دوراك مع صديق، تمرّ الحركات والأسماء المستعارة وأوراق من أنشأ الغرفة (أسماء الأوراق ونسخ مصغّرة من صورها) عبر خادم البوت. تُحفظ في ذاكرته فقط وتُحذف مع الغرفة: عند خروج أحد اللاعبين، أو بعد 15 دقيقة دون نشاط، وفي موعد أقصاه 3 ساعات.'],
        ['الروابط والأغلفة', 'عند إضافة رابط من YouTube أو Spotify أو Steam أو SoundCloud أو Vimeo، يطلب التطبيق من تلك الخدمة العنوان والغلاف. لا تتلقى الخدمة سوى هذا الرابط. في Telegram يجلب خادم البوت بيانات مقطع Spotify (الفنان والألبوم والسنة): يرسل الرابط فقط إلى Spotify ويحتفظ بالرد في الذاكرة لوقت قصير. وبالطريقة نفسها يجلب خادم البوت اسم اللعبة وتاريخ صدورها من رابط Steam.'],
        ['حذف بياناتك', 'في التطبيق: الإعدادات، ثم «حذف كل البيانات». في Telegram: الأمر /forget. ويمكنك أيضًا سحب الوصول من ' + PERM + '. تبقى الملفات على Google Drive ملكك: إذا لم تعد تحتاجها، احذف مجلد «EasyTierLister». على الكمبيوتر تُحفظ بيانات التطبيق في %LOCALAPPDATA%\\TierListApp.'],
        ['الشيفرة المصدرية', 'شيفرة التطبيق مفتوحة ويمكنك فحصها بنفسك: ' + REPO],
      ],
    },
    uk: {
      title: 'Політика конфіденційності',
      updated: 'Оновлено 4 грудня 2026 р.',
      s: [
        ['Коротко', 'EasyTierLister не показує рекламу, не збирає статистику й не продає дані. Власного сервера для зберігання тірлістів застосунок не має.'],
        ['Де зберігаються тірлісти', 'Дошки, картки, описи, теги й картинки зберігаються на вашому пристрої. Якщо ви вибрали папку на диску, копія зберігається в неї. Якщо ви увійшли через Google, копія зберігається в папку «EasyTierLister» на вашому Google Диску.'],
        ['Доступ до Google', 'Застосунок просить лише доступ drive.file. Це означає, що він бачить тільки файли, які створив сам. Інші файли на вашому Диску йому недоступні. Адреса пошти потрібна лише для того, щоб показати вам, який акаунт підключено. У програмі для Windows ключ входу зберігається на вашому комп’ютері в зашифрованому вигляді.'],
        ['Telegram-бот', 'Щоб мінізастосунок міг працювати з Google Диском, сервер бота зберігає ваш Telegram ID, адресу Google-пошти й зашифрований ключ доступу. Тірлісти через сервер не проходять: застосунок працює з Google Диском напряму. Бот не пише адресу пошти в чат.'],
        ['Гра з другом', 'У «Дурні» з другом через сервер бота проходять ходи, нікнейми й колода того, хто створив кімнату (назви та зменшені картинки карт). Вони зберігаються лише в пам’яті сервера й видаляються разом із кімнатою: коли гравець виходить, після 15 хвилин без активності й не пізніше ніж через 3 години.'],
        ['Посилання й обкладинки', 'Коли ви додаєте посилання на YouTube, Spotify, Steam, SoundCloud або Vimeo, застосунок запитує в цього сервісу назву й обкладинку. Сервіс отримує лише це посилання. У Telegram дані про трек Spotify (виконавець, альбом, рік) запитує сервер бота: він надсилає Spotify лише посилання й ненадовго тримає відповідь у пам’яті. Так само сервер бота дізнається назву й дату виходу гри за посиланням на Steam.'],
        ['Як видалити дані', 'У застосунку: Налаштування, потім «Видалити всі дані». У Telegram: команда /forget. Доступ можна відкликати й на сторінці ' + PERM + '. Файли на Google Диску залишаються вашими: якщо вони не потрібні, видаліть папку «EasyTierLister». На комп’ютері дані застосунку лежать у папці %LOCALAPPDATA%\TierListApp.'],
        ['Вихідний код', 'Код застосунку відкритий, його можна перевірити самому: ' + REPO],
      ],
    },
    kk: {
      title: 'Құпиялылық саясаты',
      updated: 'Жаңартылған күні: 2026 жылғы 4 желтоқсан.',
      s: [
        ['Қысқаша', 'EasyTierLister жарнама көрсетпейді, статистика жинамайды және деректерді сатпайды. Қолданбаның тирлистерді сақтайтын өз сервері жоқ.'],
        ['Тирлистер қайда сақталады', 'Тақталар, карточкалар, сипаттамалар, тегтер мен суреттер сіздің құрылғыңызда сақталады. Дискідегі қалтаны таңдасаңыз, көшірмесі соған сақталады. Google арқылы кірсеңіз, көшірмесі Google Дискіңіздегі «EasyTierLister» қалтасына сақталады.'],
        ['Google-ға қол жеткізу', 'Қолданба тек drive.file рұқсатын сұрайды. Яғни ол тек өзі жасаған файлдарды ғана көреді. Дискіңіздегі басқа файлдар оған қолжетімсіз. Пошта мекенжайы тек қай аккаунт қосылғанын көрсету үшін керек. Windows бағдарламасында кіру кілті компьютеріңізде шифрланған түрде сақталады.'],
        ['Telegram боты', 'Шағын қолданба Google Дискімен жұмыс істей алуы үшін бот сервері Telegram ID-іңізді, Google пошта мекенжайыңызды және шифрланған қол жеткізу кілтін сақтайды. Тирлистер сервер арқылы өтпейді: қолданба Google Дискімен тікелей жұмыс істейді. Бот пошта мекенжайын чатқа жазбайды.'],
        ['Доспен ойын', 'Доспен «Ақымақ» ойынында бот сервері арқылы жүрістер, лақап аттар және бөлмені жасаған адамның колодасы (карталардың атаулары мен кішірейтілген суреттері) өтеді. Олар тек сервер жадында сақталады және бөлмемен бірге жойылады: ойыншы шыққанда, 15 минут белсенділік болмағанда және ең кешікке дейін 3 сағаттан кейін.'],
        ['Сілтемелер мен мұқабалар', 'YouTube, Spotify, Steam, SoundCloud немесе Vimeo сілтемесін қосқанда, қолданба сол сервистен атауы мен мұқабасын сұрайды. Сервис тек осы сілтемені алады. Telegram-да Spotify трегі туралы деректерді (орындаушы, альбом, жыл) бот сервері сұрайды: ол Spotify-ға тек сілтемені жібереді және жауапты жадта қысқа уақыт сақтайды. Дәл осылай бот сервері Steam сілтемесі бойынша ойынның атауы мен шыққан күнін біледі.'],
        ['Деректерді қалай жоюға болады', 'Қолданбада: Параметрлер, содан кейін «Барлық деректерді жою». Telegram-да: /forget командасы. Рұқсатты ' + PERM + ' бетінде де кері қайтаруға болады. Google Дискідегі файлдар сіздікі болып қалады: қажет болмаса, «EasyTierLister» қалтасын жойыңыз. Компьютерде қолданба деректері %LOCALAPPDATA%\TierListApp қалтасында жатады.'],
        ['Бастапқы код', 'Қолданба коды ашық, оны өзіңіз тексере аласыз: ' + REPO],
      ],
    },
    pl: {
      title: 'Polityka prywatności',
      updated: 'Zaktualizowano 4 grudnia 2026 r.',
      s: [
        ['W skrócie', 'EasyTierLister nie wyświetla reklam, nie zbiera statystyk i nie sprzedaje danych. Aplikacja nie ma własnego serwera do przechowywania tier list.'],
        ['Gdzie są tier listy', 'Tablice, karty, opisy, tagi i obrazy są przechowywane na Twoim urządzeniu. Jeśli wybrałeś folder na dysku, kopia zapisuje się w nim. Jeśli zalogowałeś się przez Google, kopia zapisuje się w folderze „EasyTierLister” na Twoim Dysku Google.'],
        ['Dostęp do Google', 'Aplikacja prosi tylko o zakres drive.file. Oznacza to, że widzi wyłącznie pliki, które sama utworzyła. Inne pliki na Twoim Dysku są dla niej niedostępne. Adres e-mail służy tylko do pokazania, które konto jest połączone. W programie dla Windows klucz logowania jest przechowywany na Twoim komputerze w postaci zaszyfrowanej.'],
        ['Bot w Telegramie', 'Aby mini aplikacja mogła działać z Dyskiem Google, serwer bota przechowuje Twój identyfikator Telegram, adres e-mail Google i zaszyfrowany klucz dostępu. Tier listy nie przechodzą przez serwer: aplikacja łączy się z Dyskiem Google bezpośrednio. Bot nie pisze adresu e-mail na czacie.'],
        ['Gra ze znajomym', 'W „Durniu” ze znajomym przez serwer bota przechodzą ruchy, pseudonimy i talia osoby, która utworzyła pokój (nazwy i pomniejszone obrazy kart). Są przechowywane tylko w pamięci serwera i usuwane razem z pokojem: gdy gracz wyjdzie, po 15 minutach bez aktywności i najpóźniej po 3 godzinach.'],
        ['Linki i okładki', 'Gdy dodajesz link do YouTube, Spotify, Steam, SoundCloud lub Vimeo, aplikacja pyta ten serwis o tytuł i okładkę. Serwis dostaje tylko ten link. W Telegramie dane utworu ze Spotify (wykonawca, album, rok) pobiera serwer bota: wysyła do Spotify tylko link i przez krótki czas trzyma odpowiedź w pamięci. W ten sam sposób serwer bota pobiera nazwę i datę premiery gry z linku do Steam.'],
        ['Jak usunąć dane', 'W aplikacji: Ustawienia, potem „Usuń wszystkie dane”. W Telegramie: polecenie /forget. Dostęp możesz też cofnąć na stronie ' + PERM + '. Pliki na Dysku Google pozostają Twoje: jeśli nie są potrzebne, usuń folder „EasyTierLister”. Na komputerze dane aplikacji są w folderze %LOCALAPPDATA%\\TierListApp.'],
        ['Kod źródłowy', 'Kod aplikacji jest otwarty, możesz go sprawdzić sam: ' + REPO],
      ],
    },
    de: {
      title: 'Datenschutzerklärung',
      updated: 'Aktualisiert am 4. Dezember 2026.',
      s: [
        ['Kurz gesagt', 'EasyTierLister zeigt keine Werbung, sammelt keine Statistiken und verkauft keine Daten. Die App hat keinen eigenen Server zum Speichern von Tierlisten.'],
        ['Wo die Tierlisten liegen', 'Boards, Karten, Notizen, Tags und Bilder werden auf deinem Gerät gespeichert. Hast du einen Ordner auf der Festplatte gewählt, wird dort eine Kopie gespeichert. Hast du dich mit Google angemeldet, wird eine Kopie im Ordner „EasyTierLister“ in deinem Google Drive gespeichert.'],
        ['Zugriff auf Google', 'Die App fragt nur nach dem Bereich drive.file. Sie sieht also nur Dateien, die sie selbst erstellt hat. Andere Dateien in deinem Drive sind für sie nicht zugänglich. Deine E-Mail-Adresse dient nur dazu, das verbundene Konto anzuzeigen. Im Windows-Programm wird der Anmeldeschlüssel verschlüsselt auf deinem Computer gespeichert.'],
        ['Telegram-Bot', 'Damit die Mini-App mit Google Drive arbeiten kann, speichert der Bot-Server deine Telegram-ID, deine Google-E-Mail-Adresse und einen verschlüsselten Zugriffsschlüssel. Tierlisten laufen nicht über den Server: die App spricht direkt mit Google Drive. Der Bot schreibt deine E-Mail-Adresse nicht in den Chat.'],
        ['Spielen mit einem Freund', 'Bei „Durak“ mit einem Freund laufen Züge, Spitznamen und das Deck der Person, die den Raum erstellt hat (Kartennamen und verkleinerte Bilder), über den Bot-Server. Sie liegen nur in seinem Speicher und werden zusammen mit dem Raum gelöscht: wenn ein Spieler geht, nach 15 Minuten Inaktivität und spätestens nach 3 Stunden.'],
        ['Links und Cover', 'Wenn du einen Link zu YouTube, Spotify, Steam, SoundCloud oder Vimeo hinzufügst, fragt die App diesen Dienst nach Titel und Cover. Der Dienst bekommt nur diesen Link. In Telegram holt der Bot-Server die Daten eines Spotify-Songs (Künstler, Album, Jahr): er schickt Spotify nur den Link und hält die Antwort kurz im Speicher. Genauso holt der Bot-Server Titel und Erscheinungsdatum eines Spiels über den Steam-Link.'],
        ['Daten löschen', 'In der App: Einstellungen, dann „Alle Daten löschen“. In Telegram: der Befehl /forget. Den Zugriff kannst du auch auf ' + PERM + ' widerrufen. Die Dateien in Google Drive bleiben deine: brauchst du sie nicht, lösche den Ordner „EasyTierLister“. Auf dem Computer liegen die App-Daten in %LOCALAPPDATA%\\TierListApp.'],
        ['Quellcode', 'Der Code der App ist offen, du kannst ihn selbst prüfen: ' + REPO],
      ],
    },
    et: {
      title: 'Privaatsuspoliitika',
      updated: 'Uuendatud 4. detsembril 2026.',
      s: [
        ['Lühidalt', 'EasyTierLister ei näita reklaami, ei kogu statistikat ega müü andmeid. Rakendusel pole oma serverit edetabelite hoidmiseks.'],
        ['Kus edetabelid on', 'Tahvlid, kaardid, kirjeldused, sildid ja pildid hoitakse sinu seadmes. Kui valisid kausta kettal, salvestatakse koopia sinna. Kui logisid sisse Google’iga, salvestatakse koopia sinu Google Drive’i kausta „EasyTierLister“.'],
        ['Ligipääs Google’ile', 'Rakendus küsib ainult õigust drive.file. See tähendab, et ta näeb ainult faile, mille ta ise lõi. Muud failid sinu Drive’is pole talle kättesaadavad. E-posti aadressi kasutatakse ainult selleks, et näidata, milline konto on ühendatud. Windowsi programmis hoitakse sisselogimisvõtit sinu arvutis krüpteeritult.'],
        ['Telegrami bot', 'Et miniäpp saaks Google Drive’iga töötada, hoiab boti server sinu Telegrami ID-d, Google’i e-posti aadressi ja krüpteeritud ligipääsuvõtit. Edetabelid serverit ei läbi: rakendus suhtleb Google Drive’iga otse. Bot ei kirjuta e-posti aadressi vestlusse.'],
        ['Mäng sõbraga', '„Durakis“ sõbraga liiguvad boti serveri kaudu käigud, hüüdnimed ja toa loonud mängija pakk (kaartide nimed ja vähendatud pildid). Neid hoitakse ainult serveri mälus ja kustutatakse koos toaga: kui mängija lahkub, pärast 15 minutit tegevusetust ja hiljemalt 3 tunni pärast.'],
        ['Lingid ja kaanepildid', 'Kui lisad YouTube’i, Spotify, Steam, SoundCloudi või Vimeo lingi, küsib rakendus sellelt teenuselt pealkirja ja kaanepilti. Teenus saab ainult selle lingi. Telegramis küsib Spotify loo andmeid (esitaja, album, aasta) boti server: ta saadab Spotifyle ainult lingi ja hoiab vastust lühikest aega mälus. Samamoodi saab boti server Steami lingi järgi mängu nime ja ilmumiskuupäeva.'],
        ['Kuidas andmeid kustutada', 'Rakenduses: Seaded, siis „Kustuta kõik andmed“. Telegramis: käsk /forget. Ligipääsu saab tühistada ka lehel ' + PERM + '. Failid Google Drive’is jäävad sinu omaks: kui neid pole vaja, kustuta kaust „EasyTierLister“. Arvutis on rakenduse andmed kaustas %LOCALAPPDATA%\\TierListApp.'],
        ['Lähtekood', 'Rakenduse kood on avatud, saad seda ise kontrollida: ' + REPO],
      ],
    },
    sr: {
      title: 'Политика приватности',
      updated: 'Ажурирано 4. децембра 2026.',
      s: [
        ['Укратко', 'EasyTierLister не приказује рекламе, не прикупља статистику и не продаје податке. Апликација нема свој сервер за чување тир листа.'],
        ['Где се чувају тир листе', 'Табле, картице, описи, ознаке и слике чувају се на твом уређају. Ако си изабрао фасциклу на диску, копија се чува у њој. Ако си се пријавио преко Google-а, копија се чува у фасцикли „EasyTierLister” на твом Google диску.'],
        ['Приступ Google-у', 'Апликација тражи само дозволу drive.file. То значи да види само датотеке које је сама направила. Остале датотеке на твом Диску јој нису доступне. Адреса е-поште служи само да се прикаже који је налог повезан. У програму за Windows кључ за пријаву чува се на твом рачунару у шифрованом облику.'],
        ['Telegram бот', 'Да би мини апликација могла да ради са Google диском, сервер бота чува твој Telegram ID, Google адресу е-поште и шифровани кључ за приступ. Тир листе не пролазе кроз сервер: апликација ради са Google диском директно. Бот не пише адресу е-поште у ћаскање.'],
        ['Игра са пријатељем', 'У „Дураку” са пријатељем кроз сервер бота пролазе потези, надимци и шпил онога ко је направио собу (називи и умањене слике карата). Чувају се само у меморији сервера и бришу се заједно са собом: кад играч изађе, после 15 минута неактивности и најкасније после 3 сата.'],
        ['Линкови и омоти', 'Кад додаш линк на YouTube, Spotify, Steam, SoundCloud или Vimeo, апликација од тог сервиса тражи наслов и омот. Сервис добија само тај линк. У Telegram-у податке о песми са Spotify-ја (извођач, албум, година) тражи сервер бота: Spotify-ју шаље само линк и кратко држи одговор у меморији. На исти начин сервер бота преко Steam линка сазнаје назив и датум изласка игре.'],
        ['Како обрисати податке', 'У апликацији: Подешавања, па „Обриши све податке”. У Telegram-у: команда /forget. Приступ можеш опозвати и на страници ' + PERM + '. Датотеке на Google диску остају твоје: ако ти не требају, обриши фасциклу „EasyTierLister”. На рачунару су подаци апликације у фасцикли %LOCALAPPDATA%\\TierListApp.'],
        ['Изворни код', 'Код апликације је отворен, можеш га сам проверити: ' + REPO],
      ],
    },
    cs: {
      title: 'Zásady ochrany soukromí',
      updated: 'Aktualizováno 4. prosince 2026.',
      s: [
        ['Ve zkratce', 'EasyTierLister nezobrazuje reklamy, nesbírá statistiky a neprodává data. Aplikace nemá vlastní server na ukládání tier listů.'],
        ['Kde jsou tier listy', 'Nástěnky, karty, popisy, štítky a obrázky se ukládají ve tvém zařízení. Pokud jsi vybral složku na disku, ukládá se do ní kopie. Pokud ses přihlásil přes Google, ukládá se kopie do složky „EasyTierLister“ na tvém Disku Google.'],
        ['Přístup ke Googlu', 'Aplikace žádá jen o oprávnění drive.file. To znamená, že vidí jen soubory, které sama vytvořila. Ostatní soubory na tvém Disku pro ni nejsou dostupné. E-mailová adresa slouží jen k tomu, aby bylo vidět, který účet je připojený. V programu pro Windows je přihlašovací klíč uložen v počítači v šifrované podobě.'],
        ['Bot v Telegramu', 'Aby miniaplikace mohla pracovat s Diskem Google, server bota ukládá tvé Telegram ID, e-mailovou adresu Google a šifrovaný přístupový klíč. Tier listy přes server nejdou: aplikace komunikuje s Diskem Google přímo. Bot nepíše e-mailovou adresu do chatu.'],
        ['Hra s kamarádem', 'V „Durakovi“ s kamarádem jdou přes server bota tahy, přezdívky a balíček toho, kdo místnost vytvořil (názvy a zmenšené obrázky karet). Jsou jen v paměti serveru a mažou se spolu s místností: když hráč odejde, po 15 minutách nečinnosti a nejpozději po 3 hodinách.'],
        ['Odkazy a obaly', 'Když přidáš odkaz na YouTube, Spotify, Steam, SoundCloud nebo Vimeo, aplikace se této služby zeptá na název a obal. Služba dostane jen tento odkaz. V Telegramu údaje o skladbě ze Spotify (interpret, album, rok) získává server bota: Spotify posílá jen odkaz a odpověď krátce drží v paměti. Stejně tak server bota zjistí z odkazu na Steam název a datum vydání hry.'],
        ['Jak smazat data', 'V aplikaci: Nastavení, potom „Smazat všechna data“. V Telegramu: příkaz /forget. Přístup můžeš odebrat i na stránce ' + PERM + '. Soubory na Disku Google zůstávají tvoje: pokud je nepotřebuješ, smaž složku „EasyTierLister“. V počítači jsou data aplikace ve složce %LOCALAPPDATA%\\TierListApp.'],
        ['Zdrojový kód', 'Kód aplikace je otevřený, můžeš ho zkontrolovat sám: ' + REPO],
      ],
    },
    ko: {
      title: '개인정보 처리방침',
      updated: '2026년 12월 4일 업데이트.',
      s: [
        ['요약', 'EasyTierLister는 광고를 보여 주지 않고, 통계를 수집하지 않으며, 데이터를 팔지 않아요. 티어 리스트를 저장하는 자체 서버도 없어요.'],
        ['티어 리스트 저장 위치', '보드, 카드, 설명, 태그, 이미지는 내 기기에 저장돼요. 디스크의 폴더를 골랐다면 그 폴더에 사본이 저장돼요. Google로 로그인했다면 Google 드라이브의 “EasyTierLister” 폴더에 사본이 저장돼요.'],
        ['Google 접근', '앱은 drive.file 권한만 요청해요. 즉 앱이 직접 만든 파일만 볼 수 있어요. 드라이브의 다른 파일에는 접근할 수 없어요. 이메일 주소는 어떤 계정이 연결됐는지 보여 주는 데만 쓰여요. Windows 프로그램에서는 로그인 키가 컴퓨터에 암호화되어 저장돼요.'],
        ['Telegram 봇', '미니 앱이 Google 드라이브와 작동하도록 봇 서버는 Telegram ID, Google 이메일 주소, 암호화된 접근 키를 저장해요. 티어 리스트는 서버를 거치지 않아요: 앱이 Google 드라이브와 직접 통신해요. 봇은 이메일 주소를 채팅에 쓰지 않아요.'],
        ['친구와 하기', '친구와 하는 “두락”에서는 수, 닉네임, 방을 만든 사람의 덱(카드 이름과 작게 줄인 그림)이 봇 서버를 거쳐요. 서버 메모리에만 있고 방과 함께 삭제돼요: 플레이어가 나갈 때, 15분 동안 활동이 없을 때, 늦어도 3시간 뒤에요.'],
        ['링크와 커버', 'YouTube, Spotify, Steam, SoundCloud, Vimeo 링크를 추가하면 앱이 그 서비스에 제목과 커버를 요청해요. 서비스는 그 링크만 받아요. Telegram에서는 Spotify 곡 정보(아티스트, 앨범, 연도)를 봇 서버가 가져와요: Spotify에는 링크만 보내고 답은 잠시 메모리에 둬요. 같은 방식으로 봇 서버가 Steam 링크에서 게임 이름과 출시일을 가져와요.'],
        ['데이터 삭제 방법', '앱에서: 설정, 그다음 “모든 데이터 삭제”. Telegram에서: /forget 명령. ' + PERM + ' 페이지에서도 접근 권한을 취소할 수 있어요. Google 드라이브의 파일은 계속 내 것이에요: 필요 없으면 “EasyTierLister” 폴더를 삭제하세요. 컴퓨터에서는 앱 데이터가 %LOCALAPPDATA%\\TierListApp 폴더에 있어요.'],
        ['소스 코드', '앱 코드는 공개돼 있어서 직접 확인할 수 있어요: ' + REPO],
      ],
    },
  };

  const get = () => T[(typeof I18n !== 'undefined' && I18n.lang) || 'en'] || T.en;
  return { get, REPO };
})();

