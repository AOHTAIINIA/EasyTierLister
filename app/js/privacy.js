'use strict';
/* Политика конфиденциальности. Полный текст на каждом языке (не через таблицу строк). */
const Privacy = (() => {
  const REPO = 'https://github.com/AOHTAIINIA/EasyTierLister';
  const PERM = 'https://myaccount.google.com/permissions';

  const T = {
    ru: {
      title: 'Политика конфиденциальности',
      updated: 'Обновлено 28 ноября 2026 г.',
      s: [
        ['Коротко', 'EasyTierLister не показывает рекламу, не собирает статистику и не продаёт данные. Своего сервера для хранения тирлистов у приложения нет.'],
        ['Где хранятся тирлисты', 'Доски, карточки, описания, теги и картинки хранятся на вашем устройстве. Если вы выбрали папку на диске, копия сохраняется в неё. Если вы вошли через Google, копия сохраняется в папку «EasyTierLister» на вашем Google Диске.'],
        ['Доступ к Google', 'Приложение просит только доступ drive.file. Это значит, что оно видит лишь файлы, которые создало само. Остальные файлы на вашем Диске ему недоступны. Адрес почты нужен только для того, чтобы показать вам, какой аккаунт подключён. В программе для Windows ключ входа хранится на вашем компьютере в зашифрованном виде.'],
        ['Telegram-бот', 'Чтобы мини-приложение могло работать с Google Диском, сервер бота хранит ваш Telegram ID, адрес Google-почты и зашифрованный ключ доступа. Тирлисты через сервер не проходят: приложение работает с Google Диском напрямую. Бот не пишет адрес почты в чат.'],
        ['Игра с другом', 'В «Дураке» с другом через сервер бота проходят ходы, никнеймы и колода того, кто создал комнату (названия и уменьшенные картинки карт). Они хранятся только в памяти сервера и удаляются вместе с комнатой: когда игрок выходит, после 15 минут без активности и не позже чем через 3 часа.'],
        ['Ссылки и обложки', 'Когда вы добавляете ссылку на YouTube, Spotify, SoundCloud или Vimeo, приложение спрашивает у этого сервиса название и обложку. Сервис получает только эту ссылку.'],
        ['Как удалить данные', 'В приложении: Настройки, затем «Удалить все данные». В Telegram: команда /forget. Доступ можно отозвать и на странице ' + PERM + '. Файлы на Google Диске остаются вашими: если они не нужны, удалите папку «EasyTierLister». На компьютере данные приложения лежат в папке %LOCALAPPDATA%\\TierListApp.'],
        ['Исходный код', 'Код приложения открыт, его можно проверить самому: ' + REPO],
      ],
    },
    en: {
      title: 'Privacy policy',
      updated: 'Updated November 28, 2026.',
      s: [
        ['In short', 'EasyTierLister shows no ads, collects no analytics and does not sell data. The app has no server of its own for storing tier lists.'],
        ['Where tier lists are stored', 'Boards, cards, notes, tags and images are stored on your device. If you picked a folder on disk, a copy is saved there. If you signed in with Google, a copy is saved to the “EasyTierLister” folder on your Google Drive.'],
        ['Google access', 'The app only asks for the drive.file scope. This means it can only see files it created itself. Other files on your Drive are not available to it. Your email address is only used to show which account is connected. In the Windows app, the sign-in key is stored on your computer in encrypted form.'],
        ['Telegram bot', 'So that the Mini App can work with Google Drive, the bot server stores your Telegram ID, your Google email address and an encrypted access key. Tier lists do not pass through the server: the app talks to Google Drive directly. The bot does not post your email address in the chat.'],
        ['Playing with a friend', 'In Durak with a friend, moves, nicknames and the deck of the player who created the room (card titles and small copies of the pictures) pass through the bot server. They are kept only in its memory and are deleted together with the room: when a player leaves, after 15 minutes of inactivity, and at most after 3 hours.'],
        ['Links and covers', 'When you add a YouTube, Spotify, SoundCloud or Vimeo link, the app asks that service for the title and cover. The service only receives that link.'],
        ['Deleting your data', 'In the app: Settings, then “Delete all data”. In Telegram: the /forget command. You can also revoke access at ' + PERM + '. Files on Google Drive stay yours: if you don\'t need them, delete the “EasyTierLister” folder. On a computer, app data is kept in %LOCALAPPDATA%\\TierListApp.'],
        ['Source code', 'The app is open source, you can check it yourself: ' + REPO],
      ],
    },
    es: {
      title: 'Política de privacidad',
      updated: 'Actualizada el 28 de noviembre de 2026.',
      s: [
        ['En pocas palabras', 'EasyTierLister no muestra anuncios, no recoge estadísticas y no vende datos. La app no tiene servidor propio para guardar listas.'],
        ['Dónde se guardan las listas', 'Tableros, tarjetas, notas, etiquetas e imágenes se guardan en tu dispositivo. Si elegiste una carpeta en el disco, se guarda una copia allí. Si iniciaste sesión con Google, se guarda una copia en la carpeta «EasyTierLister» de tu Google Drive.'],
        ['Acceso a Google', 'La app solo pide el permiso drive.file. Es decir, solo ve los archivos que ella misma creó. El resto de archivos de tu Drive no le son accesibles. Tu correo solo se usa para mostrar qué cuenta está conectada. En la app para Windows, la clave de acceso se guarda cifrada en tu ordenador.'],
        ['Bot de Telegram', 'Para que la Mini App funcione con Google Drive, el servidor del bot guarda tu ID de Telegram, tu correo de Google y una clave de acceso cifrada. Las listas no pasan por el servidor: la app trabaja con Google Drive directamente. El bot no escribe tu correo en el chat.'],
        ['Jugar con un amigo', 'En Durak con un amigo, las jugadas, los apodos y la baraja de quien creó la sala (nombres y copias reducidas de las imágenes) pasan por el servidor del bot. Solo se guardan en su memoria y se borran junto con la sala: cuando un jugador sale, tras 15 minutos sin actividad y como máximo a las 3 horas.'],
        ['Enlaces y portadas', 'Cuando añades un enlace de YouTube, Spotify, SoundCloud o Vimeo, la app pide a ese servicio el título y la portada. El servicio solo recibe ese enlace.'],
        ['Cómo borrar tus datos', 'En la app: Ajustes, luego «Borrar todos los datos». En Telegram: el comando /forget. También puedes revocar el acceso en ' + PERM + '. Los archivos de Google Drive siguen siendo tuyos: si no los necesitas, borra la carpeta «EasyTierLister». En el ordenador, los datos de la app están en %LOCALAPPDATA%\\TierListApp.'],
        ['Código fuente', 'El código de la app es abierto, puedes revisarlo tú mismo: ' + REPO],
      ],
    },
    zh: {
      title: '隐私政策',
      updated: '更新于 2026 年 11 月 28 日。',
      s: [
        ['简要说明', 'EasyTierLister 不展示广告，不收集统计数据，也不出售数据。应用没有用来存放等级列表的服务器。'],
        ['等级列表存放在哪里', '看板、卡片、说明、标签和图片保存在你的设备上。如果你选择了磁盘文件夹，会在那里保存一份副本。如果你用 Google 登录，会在你的 Google 云端硬盘的「EasyTierLister」文件夹中保存一份副本。'],
        ['Google 访问权限', '应用只申请 drive.file 权限，也就是只能看到它自己创建的文件，你云端硬盘里的其他文件它都看不到。邮箱地址只用于显示当前连接的是哪个账号。Windows 版的登录密钥以加密形式保存在你的电脑上。'],
        ['Telegram 机器人', '为了让小程序能使用 Google 云端硬盘，机器人服务器会保存你的 Telegram ID、Google 邮箱和加密的访问密钥。等级列表不经过服务器，应用直接与 Google 云端硬盘通信。机器人不会在聊天中发送你的邮箱地址。'],
        ['与朋友对战', '与朋友玩傻瓜牌时，出牌、昵称以及创建房间者的牌组（卡牌名称和缩小的图片）会经过机器人服务器。这些数据只保存在服务器内存中，并随房间一起删除：玩家离开时、15 分钟无操作后，最迟 3 小时后。'],
        ['链接和封面', '当你添加 YouTube、Spotify、SoundCloud 或 Vimeo 链接时，应用会向该服务获取标题和封面。该服务只会收到这个链接。'],
        ['如何删除数据', '在应用中：设置，然后「删除所有数据」。在 Telegram 中：发送 /forget。也可以在 ' + PERM + ' 撤销访问权限。云端硬盘里的文件仍归你所有，不需要的话删除「EasyTierLister」文件夹即可。电脑上的应用数据位于 %LOCALAPPDATA%\\TierListApp。'],
        ['源代码', '应用代码是开源的，你可以自己查看：' + REPO],
      ],
    },
    ja: {
      title: 'プライバシーポリシー',
      updated: '2026 年 11 月 28 日更新。',
      s: [
        ['概要', 'EasyTierLister は広告を表示せず、統計を集めず、データを販売しません。ティアリストを保存するための独自サーバーはありません。'],
        ['ティアリストの保存場所', 'ボード、カード、メモ、タグ、画像はお使いのデバイスに保存されます。ディスク上のフォルダーを選んだ場合は、そこにコピーが保存されます。Google でログインした場合は、Google ドライブの「EasyTierLister」フォルダーにコピーが保存されます。'],
        ['Google へのアクセス', 'アプリが求めるのは drive.file の権限だけです。つまり、アプリ自身が作成したファイルしか見られません。ドライブ上のほかのファイルにはアクセスできません。メールアドレスは、どのアカウントが接続されているかを表示するためだけに使います。Windows 版では、ログイン用のキーはお使いのパソコンに暗号化して保存されます。'],
        ['Telegram ボット', 'ミニアプリが Google ドライブを使えるように、ボットのサーバーは Telegram ID、Google のメールアドレス、暗号化したアクセスキーを保存します。ティアリストはサーバーを経由せず、アプリが Google ドライブと直接やり取りします。ボットがチャットにメールアドレスを送ることはありません。'],
        ['友だちと対戦', '友だちとのドゥラークでは、手、ニックネーム、ルームを作った人のデッキ（カード名と縮小画像）がボットのサーバーを経由します。これらはサーバーのメモリにだけ保存され、ルームと一緒に削除されます。プレイヤーが退出したとき、15 分間操作がないとき、遅くとも 3 時間後です。'],
        ['リンクとカバー画像', 'YouTube、Spotify、SoundCloud、Vimeo のリンクを追加すると、アプリはそのサービスにタイトルとカバー画像を問い合わせます。サービスに送られるのはそのリンクだけです。'],
        ['データの削除', 'アプリでは「設定」から「すべてのデータを削除」。Telegram では /forget コマンド。' + PERM + ' でアクセスを取り消すこともできます。Google ドライブのファイルはあなたのものです。不要なら「EasyTierLister」フォルダーを削除してください。パソコン上のアプリデータは %LOCALAPPDATA%\\TierListApp にあります。'],
        ['ソースコード', 'アプリのコードは公開されているので、ご自身で確認できます：' + REPO],
      ],
    },
    ar: {
      title: 'سياسة الخصوصية',
      updated: 'آخر تحديث: 28 نوفمبر 2026.',
      s: [
        ['باختصار', 'لا يعرض EasyTierLister إعلانات، ولا يجمع إحصاءات، ولا يبيع البيانات. ليس للتطبيق خادم خاص لتخزين قوائمك.'],
        ['أين تُحفظ القوائم', 'تُحفظ اللوحات والبطاقات والملاحظات والوسوم والصور على جهازك. إن اخترت مجلدًا على القرص فتُحفظ نسخة فيه. وإن سجّلت الدخول بحساب Google فتُحفظ نسخة في مجلد «EasyTierLister» على Google Drive الخاص بك.'],
        ['الوصول إلى Google', 'يطلب التطبيق صلاحية drive.file فقط، أي أنه يرى الملفات التي أنشأها بنفسه فقط، ولا يصل إلى بقية ملفاتك على Drive. يُستخدم بريدك الإلكتروني فقط لإظهار الحساب المتصل. في برنامج Windows يُحفظ مفتاح الدخول على جهازك بشكل مشفّر.'],
        ['بوت Telegram', 'لكي يعمل التطبيق المصغّر مع Google Drive، يحفظ خادم البوت معرّفك في Telegram وبريدك في Google ومفتاح وصول مشفّرًا. القوائم لا تمر عبر الخادم: التطبيق يتواصل مع Google Drive مباشرة. لا يرسل البوت بريدك الإلكتروني في المحادثة.'],
        ['اللعب مع صديق', 'في دوراك مع صديق، تمرّ الحركات والأسماء المستعارة وأوراق من أنشأ الغرفة (أسماء الأوراق ونسخ مصغّرة من صورها) عبر خادم البوت. تُحفظ في ذاكرته فقط وتُحذف مع الغرفة: عند خروج أحد اللاعبين، أو بعد 15 دقيقة دون نشاط، وفي موعد أقصاه 3 ساعات.'],
        ['الروابط والأغلفة', 'عند إضافة رابط من YouTube أو Spotify أو SoundCloud أو Vimeo، يطلب التطبيق من تلك الخدمة العنوان والغلاف. لا تتلقى الخدمة سوى هذا الرابط.'],
        ['حذف بياناتك', 'في التطبيق: الإعدادات، ثم «حذف كل البيانات». في Telegram: الأمر /forget. ويمكنك أيضًا سحب الوصول من ' + PERM + '. تبقى الملفات على Google Drive ملكك: إذا لم تعد تحتاجها، احذف مجلد «EasyTierLister». على الكمبيوتر تُحفظ بيانات التطبيق في %LOCALAPPDATA%\\TierListApp.'],
        ['الشيفرة المصدرية', 'شيفرة التطبيق مفتوحة ويمكنك فحصها بنفسك: ' + REPO],
      ],
    },
    uk: {
      title: 'Політика конфіденційності',
      updated: 'Оновлено 28 листопада 2026 р.',
      s: [
        ['Коротко', 'EasyTierLister не показує рекламу, не збирає статистику й не продає дані. Власного сервера для зберігання тірлістів застосунок не має.'],
        ['Де зберігаються тірлісти', 'Дошки, картки, описи, теги й картинки зберігаються на вашому пристрої. Якщо ви вибрали папку на диску, копія зберігається в неї. Якщо ви увійшли через Google, копія зберігається в папку «EasyTierLister» на вашому Google Диску.'],
        ['Доступ до Google', 'Застосунок просить лише доступ drive.file. Це означає, що він бачить тільки файли, які створив сам. Інші файли на вашому Диску йому недоступні. Адреса пошти потрібна лише для того, щоб показати вам, який акаунт підключено. У програмі для Windows ключ входу зберігається на вашому комп’ютері в зашифрованому вигляді.'],
        ['Telegram-бот', 'Щоб мінізастосунок міг працювати з Google Диском, сервер бота зберігає ваш Telegram ID, адресу Google-пошти й зашифрований ключ доступу. Тірлісти через сервер не проходять: застосунок працює з Google Диском напряму. Бот не пише адресу пошти в чат.'],
        ['Гра з другом', 'У «Дурні» з другом через сервер бота проходять ходи, нікнейми й колода того, хто створив кімнату (назви та зменшені картинки карт). Вони зберігаються лише в пам’яті сервера й видаляються разом із кімнатою: коли гравець виходить, після 15 хвилин без активності й не пізніше ніж через 3 години.'],
        ['Посилання й обкладинки', 'Коли ви додаєте посилання на YouTube, Spotify, SoundCloud або Vimeo, застосунок запитує в цього сервісу назву й обкладинку. Сервіс отримує лише це посилання.'],
        ['Як видалити дані', 'У застосунку: Налаштування, потім «Видалити всі дані». У Telegram: команда /forget. Доступ можна відкликати й на сторінці ' + PERM + '. Файли на Google Диску залишаються вашими: якщо вони не потрібні, видаліть папку «EasyTierLister». На комп’ютері дані застосунку лежать у папці %LOCALAPPDATA%\TierListApp.'],
        ['Вихідний код', 'Код застосунку відкритий, його можна перевірити самому: ' + REPO],
      ],
    },
    kk: {
      title: 'Құпиялылық саясаты',
      updated: 'Жаңартылған күні: 2026 жылғы 28 қараша.',
      s: [
        ['Қысқаша', 'EasyTierLister жарнама көрсетпейді, статистика жинамайды және деректерді сатпайды. Қолданбаның тирлистерді сақтайтын өз сервері жоқ.'],
        ['Тирлистер қайда сақталады', 'Тақталар, карточкалар, сипаттамалар, тегтер мен суреттер сіздің құрылғыңызда сақталады. Дискідегі қалтаны таңдасаңыз, көшірмесі соған сақталады. Google арқылы кірсеңіз, көшірмесі Google Дискіңіздегі «EasyTierLister» қалтасына сақталады.'],
        ['Google-ға қол жеткізу', 'Қолданба тек drive.file рұқсатын сұрайды. Яғни ол тек өзі жасаған файлдарды ғана көреді. Дискіңіздегі басқа файлдар оған қолжетімсіз. Пошта мекенжайы тек қай аккаунт қосылғанын көрсету үшін керек. Windows бағдарламасында кіру кілті компьютеріңізде шифрланған түрде сақталады.'],
        ['Telegram боты', 'Шағын қолданба Google Дискімен жұмыс істей алуы үшін бот сервері Telegram ID-іңізді, Google пошта мекенжайыңызды және шифрланған қол жеткізу кілтін сақтайды. Тирлистер сервер арқылы өтпейді: қолданба Google Дискімен тікелей жұмыс істейді. Бот пошта мекенжайын чатқа жазбайды.'],
        ['Доспен ойын', 'Доспен «Ақымақ» ойынында бот сервері арқылы жүрістер, лақап аттар және бөлмені жасаған адамның колодасы (карталардың атаулары мен кішірейтілген суреттері) өтеді. Олар тек сервер жадында сақталады және бөлмемен бірге жойылады: ойыншы шыққанда, 15 минут белсенділік болмағанда және ең кешікке дейін 3 сағаттан кейін.'],
        ['Сілтемелер мен мұқабалар', 'YouTube, Spotify, SoundCloud немесе Vimeo сілтемесін қосқанда, қолданба сол сервистен атауы мен мұқабасын сұрайды. Сервис тек осы сілтемені алады.'],
        ['Деректерді қалай жоюға болады', 'Қолданбада: Параметрлер, содан кейін «Барлық деректерді жою». Telegram-да: /forget командасы. Рұқсатты ' + PERM + ' бетінде де кері қайтаруға болады. Google Дискідегі файлдар сіздікі болып қалады: қажет болмаса, «EasyTierLister» қалтасын жойыңыз. Компьютерде қолданба деректері %LOCALAPPDATA%\TierListApp қалтасында жатады.'],
        ['Бастапқы код', 'Қолданба коды ашық, оны өзіңіз тексере аласыз: ' + REPO],
      ],
    },
  };

  const get = () => T[(typeof I18n !== 'undefined' && I18n.lang) || 'en'] || T.en;
  return { get, REPO };
})();
