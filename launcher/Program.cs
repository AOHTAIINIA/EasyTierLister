// EasyTierLister - оболочка в одном .exe.
// Внутри: веб-интерфейс (app/*) и библиотеки WebView2. При запуске всё распаковывается
// в %LOCALAPPDATA%\TierListApp и открывается в окне на движке WebView2 (уже есть в Windows 10/11).
// Компилируется встроенным в Windows csc.exe (.NET Framework 4.x, C# 5) - см. build.ps1.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace TierListApp
{
    internal static class Program
    {
        public const string Host = "app.tierlist.example";
        public static string Root;
        public static string WebDir;
        public static string DataDir;
        public static string ShotPath;
        public static string ScriptPath;
        public static int ShotDelay = 2500;
        public static string ShotLang;
        public static Size ShotSize = new Size(1480, 940); // окно для снимков в тестах
        public static string ShotUrl;           // --url (только вместе с --shot): открыть другую страницу для самопроверки
        public static bool Gpu = true;          // аппаратное ускорение (settings.json → "gpu")
        public static bool GpuArg;              // --gpu on|off задан явно (тесты)
        public static int WaitPid;              // --wait-pid: дождаться закрытия старого окна при перезапуске
        public static string SettingsPath { get { return Path.Combine(Root, "settings.json"); } }
        public static bool En { get { return System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName != "ru"; } }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool SetDllDirectory(string path);

        [STAThread]
        private static int Main(string[] args)
        {
            AppDomain.CurrentDomain.AssemblyResolve += ResolveFromResources;
            try
            {
                return Run(args);
            }
            catch (Exception ex)
            {
                MessageBox.Show((En ? "Could not start the app:\n\n" : "Не удалось запустить приложение:\n\n") + ex, "EasyTierLister", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        private static int Run(string[] args)
        {
            ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072; // TLS 1.2 для запросов к Google
            Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TierListApp");
            DataDir = Path.Combine(Root, "WebView2");
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--shot" && i + 1 < args.Length) ShotPath = Path.GetFullPath(args[++i]);
                else if (args[i] == "--script" && i + 1 < args.Length) ScriptPath = Path.GetFullPath(args[++i]);
                else if (args[i] == "--data" && i + 1 < args.Length) DataDir = Path.GetFullPath(args[++i]);
                else if (args[i] == "--delay" && i + 1 < args.Length) ShotDelay = int.Parse(args[++i]);
                else if (args[i] == "--lang" && i + 1 < args.Length) ShotLang = args[++i];
                else if (args[i] == "--size" && i + 1 < args.Length)
                {
                    // размер окна для снимков в тестах: --size 1280x720
                    string[] wh = args[++i].Split('x');
                    int w, h;
                    if (wh.Length == 2 && int.TryParse(wh[0], out w) && int.TryParse(wh[1], out h) && w >= 320 && h >= 240) ShotSize = new Size(w, h);
                }
                else if (args[i] == "--url" && i + 1 < args.Length) ShotUrl = args[++i];
                else if (args[i] == "--gpu" && i + 1 < args.Length) { Gpu = args[++i] != "off"; GpuArg = true; }
                else if (args[i] == "--wait-pid" && i + 1 < args.Length) int.TryParse(args[++i], out WaitPid);
            }

            if (ShotPath != null) Root = DataDir; // тесты не трогают настоящие данные и вход Google
            if (!GpuArg) Gpu = ReadSettings().Gpu;

            if (WaitPid > 0)
            {
                try { Process.GetProcessById(WaitPid).WaitForExit(15000); } catch (Exception) { /* уже закрыт */ }
            }

            bool created;
            Mutex mutex = null;
            if (ShotPath == null)
            {
                mutex = new Mutex(true, "TierListApp.SingleInstance", out created);
                if (!created)
                {
                    MessageBox.Show(En ? "EasyTierLister is already open." : "EasyTierLister уже открыт.", "EasyTierLister", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return 0;
                }
            }

            // в режиме теста распаковываем во временную папку, чтобы не мешать открытому приложению
            WebDir = Path.Combine(ShotPath != null ? Path.Combine(DataDir, "_web") : Root, "web");
            string binDir = Path.Combine(ShotPath != null ? DataDir : Root, "bin");
            ExtractResources(WebDir, binDir);
            SetDllDirectory(binDir);

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(MainForm.Create());
            GC.KeepAlive(mutex);
            return 0;
        }

        private static void ExtractResources(string webDir, string binDir)
        {
            Directory.CreateDirectory(webDir);
            Directory.CreateDirectory(binDir);
            Assembly asm = Assembly.GetExecutingAssembly();
            foreach (string name in asm.GetManifestResourceNames())
            {
                string target = null;
                if (name.StartsWith("web/")) target = Path.Combine(webDir, name.Substring(4).Replace('/', Path.DirectorySeparatorChar));
                else if (name.StartsWith("native/")) target = Path.Combine(binDir, name.Substring(7));
                if (target == null) continue;
                Directory.CreateDirectory(Path.GetDirectoryName(target));
                using (Stream s = asm.GetManifestResourceStream(name))
                {
                    byte[] data = ReadAll(s);
                    if (File.Exists(target) && SameBytes(target, data)) continue;
                    try { File.WriteAllBytes(target, data); }
                    catch (IOException) { /* файл занят - оставляем прежний */ }
                }
            }
        }

        private static bool SameBytes(string path, byte[] data)
        {
            FileInfo fi = new FileInfo(path);
            if (fi.Length != data.Length) return false;
            byte[] cur = File.ReadAllBytes(path);
            for (int i = 0; i < cur.Length; i++) if (cur[i] != data[i]) return false;
            return true;
        }

        private static byte[] ReadAll(Stream s)
        {
            using (MemoryStream ms = new MemoryStream())
            {
                s.CopyTo(ms);
                return ms.ToArray();
            }
        }

        private static Assembly ResolveFromResources(object sender, ResolveEventArgs e)
        {
            string name = new AssemblyName(e.Name).Name;
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("lib/" + name + ".dll"))
            {
                if (s == null) return null;
                return Assembly.Load(ReadAll(s));
            }
        }

        public static MainForm ActiveForm2;

        public class Settings { public bool Gpu = true; }

        public static Settings ReadSettings()
        {
            Settings s = new Settings();
            try
            {
                if (File.Exists(SettingsPath))
                {
                    Dictionary<string, object> d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(SettingsPath, Encoding.UTF8));
                    object v;
                    if (d != null && d.TryGetValue("gpu", out v) && v is bool) s.Gpu = (bool)v;
                }
            }
            catch (Exception) { /* повреждённый файл - значения по умолчанию */ }
            return s;
        }

        public static void WriteSettings(Settings s)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["gpu"] = s.Gpu;
            Directory.CreateDirectory(Root);
            File.WriteAllText(SettingsPath, new JavaScriptSerializer().Serialize(d), new UTF8Encoding(false));
        }

        // Полное удаление: после закрытия окна удаляется папка данных (WebView2, настройки, ключ Google),
        // а по желанию и сам exe. Пока приложение открыто, эти файлы заняты, поэтому удаляет отдельный процесс.
        public static void WipeAndExit(bool deleteExe)
        {
            Func<string, string> q = s => "'" + s.Replace("'", "''") + "'";
            string script =
                "$p=" + Process.GetCurrentProcess().Id + ";try{Wait-Process -Id $p -Timeout 30 -ErrorAction Stop}catch{}\n" +
                "function Remove-Retry($x){for($i=0;$i -lt 25;$i++){try{if(Test-Path -LiteralPath $x){Remove-Item -LiteralPath $x -Recurse -Force -ErrorAction Stop};return}catch{Start-Sleep -Milliseconds 800}}}\n" +
                "Remove-Retry " + q(Root) + "\n" +
                (deleteExe ? "Remove-Retry " + q(Application.ExecutablePath) + "\n" : "");
            string enc = Convert.ToBase64String(Encoding.Unicode.GetBytes(script));
            Process.Start(new ProcessStartInfo("powershell.exe", "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand " + enc)
                { UseShellExecute = false, CreateNoWindow = true });
            CloseMain();
        }

        public static void Restart()
        {
            string args = "--wait-pid " + Process.GetCurrentProcess().Id;
            Process.Start(new ProcessStartInfo(Application.ExecutablePath, args) { UseShellExecute = false });
            CloseMain();
        }

        // Закрыть главное окно из потока моста (или выйти, если окна уже нет)
        private static void CloseMain()
        {
            MainForm f = ActiveForm2;
            if (f != null) f.BeginInvoke((Action)delegate { f.Close(); });
            else Application.Exit();
        }

        public static void OpenExternal(string uri)
        {
            if (string.IsNullOrEmpty(uri)) return;
            if (!(uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || uri.StartsWith("mailto:", StringComparison.OrdinalIgnoreCase))) return;
            try { Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true }); }
            catch (Exception) { }
        }
    }

    internal class MainForm : Form
    {
        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        private Microsoft.Web.WebView2.WinForms.WebView2 web;
        private bool shotDone;

        [MethodImpl(MethodImplOptions.NoInlining)]
        public static Form Create() { return new MainForm(); }

        private MainForm()
        {
            Text = "EasyTierLister";
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch (Exception) { }
            BackColor = Color.FromArgb(17, 17, 19);
            MinimumSize = new Size(760, 540);
            Size = new Size(1480, 940);
            StartPosition = FormStartPosition.CenterScreen;
            if (Program.ShotPath != null)
            {
                StartPosition = FormStartPosition.Manual;
                Location = new Point(-4000, -4000);
                ShowInTaskbar = false;
                MinimumSize = Size.Empty;
                Size = Program.ShotSize;
            }
            else
            {
                Rectangle wa = Screen.PrimaryScreen.WorkingArea;
                if (wa.Width < 1560 || wa.Height < 1000) WindowState = FormWindowState.Maximized;
            }

            web = new Microsoft.Web.WebView2.WinForms.WebView2();
            web.Dock = DockStyle.Fill;
            web.DefaultBackgroundColor = Color.FromArgb(17, 17, 19);
            Controls.Add(web);
            Load += OnLoadAsync;
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            int on = 1;
            try
            {
                DwmSetWindowAttribute(Handle, 20, ref on, 4);   // тёмный заголовок окна
                int round = 2;
                DwmSetWindowAttribute(Handle, 33, ref round, 4); // скруглённые углы Windows 11
            }
            catch (Exception) { }
        }

        private async void OnLoadAsync(object sender, EventArgs e)
        {
            try
            {
                // Аппаратное ускорение: по умолчанию включено; выключается в настройках приложения
                Microsoft.Web.WebView2.Core.CoreWebView2EnvironmentOptions opts = new Microsoft.Web.WebView2.Core.CoreWebView2EnvironmentOptions();
                if (!Program.Gpu) opts.AdditionalBrowserArguments = "--disable-gpu --disable-gpu-compositing";
                Exception last = null;
                for (int attempt = 0; attempt < 6; attempt++)
                {
                    try
                    {
                        Microsoft.Web.WebView2.Core.CoreWebView2Environment env =
                            await Microsoft.Web.WebView2.Core.CoreWebView2Environment.CreateAsync(null, Program.DataDir, opts);
                        await web.EnsureCoreWebView2Async(env);
                        last = null;
                        break;
                    }
                    catch (Exception ex2)
                    {
                        // после перезапуска старый процесс браузера может ещё закрываться
                        last = ex2;
                    }
                    if (web.CoreWebView2 != null) break;
                    await Task.Delay(700);
                }
                if (last != null && web.CoreWebView2 == null) throw last;
            }
            catch (Exception ex)
            {
                if (Program.ShotPath != null)
                {
                    File.WriteAllText(Program.ShotPath + ".txt", "INIT ERROR: " + ex);
                    Close();
                    return;
                }
                DialogResult r = MessageBox.Show(
                    (Program.En ? "The app needs the Microsoft Edge WebView2 Runtime (usually already included in Windows 10/11).\n\nOpen the download page?\n\n"
                            : "Для работы нужен компонент Microsoft Edge WebView2 Runtime (обычно уже есть в Windows 10/11).\n\nОткрыть страницу загрузки?\n\n") + ex.Message,
                    "EasyTierLister", MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
                if (r == DialogResult.Yes) Program.OpenExternal("https://developer.microsoft.com/microsoft-edge/webview2/");
                Close();
                return;
            }

            Microsoft.Web.WebView2.Core.CoreWebView2 core = web.CoreWebView2;
            Program.ActiveForm2 = this;
            // Интерфейс лежит локально - дисковый кэш не нужен и мешает обновлениям (данные IndexedDB не трогаются)
            try { await core.Profile.ClearBrowsingDataAsync(Microsoft.Web.WebView2.Core.CoreWebView2BrowsingDataKinds.DiskCache); }
            catch (Exception) { }
            core.SetVirtualHostNameToFolderMapping(Program.Host, Program.WebDir,
                Microsoft.Web.WebView2.Core.CoreWebView2HostResourceAccessKind.Allow);
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDevToolsEnabled = true;
            core.Settings.IsZoomControlEnabled = false; // масштабом управляет интерфейс (настройка «Масштаб»)

            core.NewWindowRequested += delegate (object s, Microsoft.Web.WebView2.Core.CoreWebView2NewWindowRequestedEventArgs a)
            {
                // новые окна не открываем внутри приложения: всё уходит в обычный браузер
                a.Handled = true;
                Program.OpenExternal(a.Uri);
            };
            core.NavigationStarting += delegate (object s, Microsoft.Web.WebView2.Core.CoreWebView2NavigationStartingEventArgs a)
            {
                if (a.Uri.StartsWith("https://" + Program.Host + "/", StringComparison.OrdinalIgnoreCase)) return;
                if (a.Uri.StartsWith("about:") || a.Uri.StartsWith("data:") || a.Uri.StartsWith("blob:")) return;
                if (Program.ShotPath != null && Program.ShotUrl != null && a.Uri.StartsWith(Program.ShotUrl.Split('#')[0].Split('?')[0], StringComparison.OrdinalIgnoreCase)) return;
                a.Cancel = true;
                Program.OpenExternal(a.Uri);
            };
            core.DocumentTitleChanged += delegate { Text = string.IsNullOrEmpty(core.DocumentTitle) ? "EasyTierLister" : core.DocumentTitle; };
            core.WebMessageReceived += OnWebMessage;
            if (Program.ShotPath != null) core.NavigationCompleted += OnShotNavigationCompleted;

            List<string> query = new List<string>();
            if (Program.ShotLang != null) query.Add("lang=" + Uri.EscapeDataString(Program.ShotLang));
            if (!Program.Gpu) query.Add("gpu=0");
            if (Program.ShotPath != null && Program.ShotUrl != null) core.Navigate(Program.ShotUrl);
            else core.Navigate("https://" + Program.Host + "/index.html" + (query.Count > 0 ? "?" + string.Join("&", query) : ""));
        }

        // Мост для интерфейса: работа с папкой хранилища на диске
        private async void OnWebMessage(object sender, Microsoft.Web.WebView2.Core.CoreWebView2WebMessageReceivedEventArgs e)
        {
            if (!e.Source.StartsWith("https://" + Program.Host + "/", StringComparison.OrdinalIgnoreCase)) return;
            string raw;
            try { raw = e.TryGetWebMessageAsString(); } catch (Exception) { return; }
            JavaScriptSerializer ser = new JavaScriptSerializer();
            ser.MaxJsonLength = int.MaxValue;
            Dictionary<string, object> reply = new Dictionary<string, object>();
            string error = null;
            try
            {
                Dictionary<string, object> msg = ser.Deserialize<Dictionary<string, object>>(raw);
                reply["id"] = msg["id"];
                Dictionary<string, object> args = msg.ContainsKey("args") ? msg["args"] as Dictionary<string, object> : null;
                object result = Bridge.Handle((string)msg["cmd"], args ?? new Dictionary<string, object>(), this);
                Task<object> pending = result as Task<object>;
                if (pending != null) result = await pending;
                reply["result"] = result;
                reply["ok"] = true;
            }
            catch (Exception ex)
            {
                error = ex.Message;
            }
            if (error != null)
            {
                reply["ok"] = false;
                reply["error"] = error;
            }
            if (web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsString(ser.Serialize(reply));
        }

        public void SetZoom(double z)
        {
            if (web != null) web.ZoomFactor = Math.Max(0.5, Math.Min(2.0, z));
        }

        // Вернуть окно на передний план после входа в браузере
        public void BringToFront2()
        {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            TopMost = true; Activate(); TopMost = false;
        }

        // Режим самопроверки: --shot out.png [--script test.js] [--data dir]
        private async void OnShotNavigationCompleted(object sender, Microsoft.Web.WebView2.Core.CoreWebView2NavigationCompletedEventArgs e)
        {
            if (shotDone) return;
            shotDone = true;
            Microsoft.Web.WebView2.Core.CoreWebView2 core = web.CoreWebView2;
            StringBuilder log = new StringBuilder();
            try
            {
                await Task.Delay(1200);
                if (Program.ScriptPath != null)
                {
                    string script = File.ReadAllText(Program.ScriptPath, Encoding.UTF8);
                    await core.ExecuteScriptAsync(script);
                    for (int i = 0; i < 100; i++)
                    {
                        string done = await core.ExecuteScriptAsync("!!window.__testDone");
                        if (done == "true") break;
                        await Task.Delay(200);
                    }
                    log.AppendLine("TEST: " + await core.ExecuteScriptAsync("JSON.stringify(window.__testLog || [])"));
                }
                await Task.Delay(Program.ShotDelay);
                log.AppendLine("ERRORS: " + await core.ExecuteScriptAsync("JSON.stringify(window.__errors || [])"));
                log.AppendLine("READY: " + await core.ExecuteScriptAsync("!!window.__ready"));
                using (FileStream fs = File.Create(Program.ShotPath))
                {
                    await core.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png, fs);
                }
            }
            catch (Exception ex)
            {
                log.AppendLine("SHOT ERROR: " + ex);
            }
            File.WriteAllText(Program.ShotPath + ".txt", log.ToString(), Encoding.UTF8);
            Close();
        }
    }

    internal static class Bridge
    {
        private static bool Flag(Dictionary<string, object> a, string key)
        {
            object v;
            return a.TryGetValue(key, out v) && v is bool && (bool)v;
        }

        private static string Str(Dictionary<string, object> a, string key)
        {
            object v;
            return a.TryGetValue(key, out v) && v != null ? v.ToString() : null;
        }

        private static string PathArg(Dictionary<string, object> a)
        {
            string p = Str(a, "path");
            if (string.IsNullOrEmpty(p) || !Path.IsPathRooted(p)) throw new ArgumentException("Нужен полный путь");
            return Path.GetFullPath(p);
        }

        // Файлы, с которыми интерфейсу можно работать: состояние и картинки в папке images.
        // Даже если в интерфейс попадёт чужой код, читать и писать другие файлы через мост он не сможет.
        private static readonly System.Text.RegularExpressions.Regex ImageName =
            new System.Text.RegularExpressions.Regex(@"^img_[A-Za-z0-9_-]{1,64}\.(webp|jpg|jpeg|png|gif|svg|avif|bin)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

        private static string StateFileArg(Dictionary<string, object> a)
        {
            string p = PathArg(a);
            if (!string.Equals(Path.GetFileName(p), "tierlists-state.json", StringComparison.OrdinalIgnoreCase)) throw new ArgumentException("Недопустимый файл");
            return p;
        }

        private static string ImagesDirArg(Dictionary<string, object> a)
        {
            string p = PathArg(a);
            if (!string.Equals(Path.GetFileName(p.TrimEnd('\\')), "images", StringComparison.OrdinalIgnoreCase)) throw new ArgumentException("Недопустимая папка");
            return p;
        }

        private static string ImageFileArg(Dictionary<string, object> a)
        {
            string p = PathArg(a);
            string dir = Path.GetFileName(Path.GetDirectoryName(p) ?? "");
            if (!string.Equals(dir, "images", StringComparison.OrdinalIgnoreCase) || !ImageName.IsMatch(Path.GetFileName(p))) throw new ArgumentException("Недопустимый файл");
            return p;
        }

        public static object Handle(string cmd, Dictionary<string, object> a, IWin32Window owner)
        {
            switch (cmd)
            {
                case "info":
                {
                    Dictionary<string, object> r = new Dictionary<string, object>();
                    r["documents"] = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
                    r["suggestions"] = DetectClouds();
                    r["appData"] = Program.Root;
                    return r;
                }
                case "exists":
                {
                    string p = PathArg(a);
                    return File.Exists(p) || Directory.Exists(p);
                }
                case "ensureDir":
                    Directory.CreateDirectory(PathArg(a));
                    return true;
                case "readText":
                {
                    string p = StateFileArg(a);
                    return File.Exists(p) ? File.ReadAllText(p, Encoding.UTF8) : null;
                }
                case "writeText":
                {
                    string p = StateFileArg(a);
                    WriteAtomic(p, new UTF8Encoding(false).GetBytes(Str(a, "text") ?? ""));
                    return true;
                }
                case "list":
                {
                    string p = ImagesDirArg(a);
                    List<string> names = new List<string>();
                    if (Directory.Exists(p)) foreach (string f in Directory.GetFiles(p)) names.Add(Path.GetFileName(f));
                    return names;
                }
                case "readBase64":
                {
                    string p = ImageFileArg(a);
                    return File.Exists(p) ? Convert.ToBase64String(File.ReadAllBytes(p)) : null;
                }
                case "writeBase64":
                {
                    string p = ImageFileArg(a);
                    WriteAtomic(p, Convert.FromBase64String(Str(a, "data") ?? ""));
                    return true;
                }
                case "pickFolder":
                    return FolderPicker.Pick(owner, Str(a, "initial"), Str(a, "title") ?? "Выберите папку для тирлистов");
                case "openFolder":
                {
                    string p = PathArg(a);
                    if (Directory.Exists(p)) Process.Start("explorer.exe", "\"" + p + "\"");
                    return true;
                }
                case "getNative":
                {
                    Dictionary<string, object> r = new Dictionary<string, object>();
                    r["gpu"] = Program.Gpu;
                    r["gpuSaved"] = Program.ReadSettings().Gpu;
                    r["dataDir"] = Program.Root;
                    return r;
                }
                case "setNative":
                {
                    Program.Settings s = Program.ReadSettings();
                    object v;
                    if (a.TryGetValue("gpu", out v) && v is bool) s.Gpu = (bool)v;
                    Program.WriteSettings(s);
                    return true;
                }
                case "restart":
                    Program.Restart();
                    return true;
                case "setZoom":
                {
                    object v;
                    MainForm f = owner as MainForm;
                    if (f != null && a.TryGetValue("value", out v) && v != null) f.SetZoom(Convert.ToDouble(v, System.Globalization.CultureInfo.InvariantCulture));
                    return true;
                }
                case "googleStatus":
                    return GoogleAuth.Status();
                case "googleConfig":
                    GoogleAuth.SaveConfig(Str(a, "json"));
                    return GoogleAuth.Status();
                case "googleSignIn":
                    return GoogleAuth.SignIn(owner as MainForm, Str(a, "lang"));
                case "googleToken":
                    // force: Диск ответил 401, ключ из памяти уже не годится
                    return GoogleAuth.GetToken(Flag(a, "force"));
                case "googleSignOut":
                    return GoogleAuth.SignOut();
                case "removeAppFiles":
                {
                    // удалить из папки синхронизации только файлы приложения
                    string p = PathArg(a);
                    if (!Directory.Exists(p)) return true;
                    foreach (string n in new[] { "tierlists-state.json", "tierlists-state.json.tmp" })
                    {
                        string fp = Path.Combine(p, n);
                        if (File.Exists(fp)) File.Delete(fp);
                    }
                    string img = Path.Combine(p, "images");
                    if (Directory.Exists(img)) Directory.Delete(img, true);
                    if (Directory.GetFileSystemEntries(p).Length == 0) Directory.Delete(p);
                    return true;
                }
                case "wipeAndExit":
                {
                    bool exe = Flag(a, "exe");
                    if (Program.ShotPath != null) return "test"; // в тестах ничего не удаляем
                    Program.WipeAndExit(exe);
                    return true;
                }
                default:
                    throw new ArgumentException("Неизвестная команда: " + cmd);
            }
        }

        private static void WriteAtomic(string path, byte[] data)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            string tmp = path + ".tmp";
            File.WriteAllBytes(tmp, data);
            if (File.Exists(path)) File.Replace(tmp, path, null, true);
            else File.Move(tmp, path);
        }

        private static List<Dictionary<string, object>> DetectClouds()
        {
            List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            Action<string, string, string> add = delegate (string kind, string name, string path)
            {
                try
                {
                    if (string.IsNullOrEmpty(path) || !Directory.Exists(path)) return;
                    path = Path.GetFullPath(path).TrimEnd('\\');
                    if (!seen.Add(path)) return;
                    Dictionary<string, object> d = new Dictionary<string, object>();
                    d["kind"] = kind; d["name"] = name; d["path"] = path;
                    list.Add(d);
                }
                catch (Exception) { }
            };
            string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

            // Google Диск для компьютера: виртуальный диск с папкой «Мой диск»
            foreach (DriveInfo d in DriveInfo.GetDrives())
            {
                try
                {
                    if (d.DriveType != DriveType.Fixed || !d.IsReady) continue;
                    add("gdrive", "Google Диск", Path.Combine(d.RootDirectory.FullName, "Мой диск"));
                    add("gdrive", "Google Диск", Path.Combine(d.RootDirectory.FullName, "My Drive"));
                }
                catch (Exception) { }
            }
            add("gdrive", "Google Диск", Path.Combine(home, "Google Drive", "My Drive"));
            add("gdrive", "Google Диск", Path.Combine(home, "Google Drive"));
            add("gdrive", "Google Диск", Path.Combine(home, "My Drive"));

            add("onedrive", "OneDrive", Environment.GetEnvironmentVariable("OneDriveConsumer"));
            add("onedrive", "OneDrive (работа)", Environment.GetEnvironmentVariable("OneDriveCommercial"));
            add("onedrive", "OneDrive", Environment.GetEnvironmentVariable("OneDrive"));

            add("yandex", "Яндекс Диск", Path.Combine(home, "YandexDisk"));
            add("yandex", "Яндекс Диск", Path.Combine(home, "Яндекс.Диск"));

            string dropbox = Path.Combine(home, "Dropbox");
            try
            {
                string info = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Dropbox", "info.json");
                if (File.Exists(info))
                {
                    System.Text.RegularExpressions.Match m = System.Text.RegularExpressions.Regex.Match(File.ReadAllText(info), "\"path\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
                    if (m.Success) dropbox = m.Groups[1].Value.Replace("\\\\", "\\");
                }
            }
            catch (Exception) { }
            add("dropbox", "Dropbox", dropbox);
            add("icloud", "iCloud Drive", Path.Combine(home, "iCloudDrive"));
            add("mailru", "Облако Mail", Path.Combine(home, "Облако Mail.Ru"));
            return list;
        }
    }

    // Вход через Google для десктопа: системный браузер + приём кода на 127.0.0.1 + PKCE.
    // Ключ обновления хранится зашифрованным (DPAPI, только для текущего пользователя Windows).
    internal static class GoogleAuth
    {
        private const string Scope = "openid email https://www.googleapis.com/auth/drive.file";
        private static string clientId, clientSecret;
        private static string accessToken, refreshToken, email;
        private static DateTime accessExp = DateTime.MinValue;
        private static bool loaded;

        private static string TokenFile { get { return Path.Combine(Program.Root, "google.dat"); } }
        private static string ConfigFile { get { return Path.Combine(Program.Root, "google-client.json"); } }

        private static JavaScriptSerializer Json()
        {
            JavaScriptSerializer s = new JavaScriptSerializer();
            s.MaxJsonLength = int.MaxValue;
            return s;
        }

        // Понимает и файл, скачанный из Google Cloud ({"installed":{...}}), и простой {"client_id","client_secret"}
        private static bool ParseConfig(string json, out string id, out string secret)
        {
            id = null; secret = null;
            if (string.IsNullOrEmpty(json)) return false;
            Dictionary<string, object> d = Json().Deserialize<Dictionary<string, object>>(json);
            foreach (string key in new[] { "installed", "web" })
                if (d.ContainsKey(key) && d[key] is Dictionary<string, object>) { d = (Dictionary<string, object>)d[key]; break; }
            object v;
            if (d.TryGetValue("client_id", out v) && v != null) id = v.ToString();
            if (d.TryGetValue("client_secret", out v) && v != null) secret = v.ToString();
            return !string.IsNullOrEmpty(id);
        }

        private static void Load()
        {
            if (loaded) return;
            loaded = true;
            try
            {
                string json = null;
                if (File.Exists(ConfigFile)) json = File.ReadAllText(ConfigFile, Encoding.UTF8);
                else
                {
                    using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("config/google-client.json"))
                        if (s != null) using (StreamReader r = new StreamReader(s, Encoding.UTF8)) json = r.ReadToEnd();
                }
                ParseConfig(json, out clientId, out clientSecret);
            }
            catch (Exception) { }
            try
            {
                if (File.Exists(TokenFile))
                {
                    byte[] plain = ProtectedData.Unprotect(File.ReadAllBytes(TokenFile), null, DataProtectionScope.CurrentUser);
                    Dictionary<string, object> t = Json().Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(plain));
                    refreshToken = t.ContainsKey("refresh_token") ? (string)t["refresh_token"] : null;
                    email = t.ContainsKey("email") ? (string)t["email"] : null;
                }
            }
            catch (Exception) { refreshToken = null; }
        }

        public static void SaveConfig(string json)
        {
            string id, secret;
            if (!ParseConfig(json, out id, out secret)) throw new ArgumentException("В файле нет client_id. Скачайте JSON клиента типа «Desktop app».");
            Directory.CreateDirectory(Program.Root);
            File.WriteAllText(ConfigFile, json, Encoding.UTF8);
            clientId = id; clientSecret = secret;
        }

        public static object Status()
        {
            Load();
            Dictionary<string, object> r = new Dictionary<string, object>();
            r["configured"] = !string.IsNullOrEmpty(clientId);
            r["signedIn"] = !string.IsNullOrEmpty(refreshToken);
            r["email"] = email;
            return r;
        }

        private static string B64Url(byte[] b) { return Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_'); }

        private static string RandomString(int bytes)
        {
            byte[] b = new byte[bytes];
            using (RandomNumberGenerator rng = RandomNumberGenerator.Create()) rng.GetBytes(b);
            return B64Url(b);
        }

        private static Dictionary<string, string> ParseQuery(string q)
        {
            Dictionary<string, string> d = new Dictionary<string, string>();
            foreach (string part in q.TrimStart('?').Split('&'))
            {
                if (part.Length == 0) continue;
                int i = part.IndexOf('=');
                string k = Uri.UnescapeDataString((i < 0 ? part : part.Substring(0, i)).Replace('+', ' '));
                string v = i < 0 ? "" : Uri.UnescapeDataString(part.Substring(i + 1).Replace('+', ' '));
                d[k] = v;
            }
            return d;
        }

        private static async Task<string> ReadRequestLine(NetworkStream ns)
        {
            byte[] buf = new byte[8192];
            StringBuilder sb = new StringBuilder();
            Task<int> read = ns.ReadAsync(buf, 0, buf.Length);
            if (await Task.WhenAny(read, Task.Delay(5000)) != read) return null;
            int n = read.Result;
            if (n <= 0) return null;
            sb.Append(Encoding.ASCII.GetString(buf, 0, n));
            string s = sb.ToString();
            int eol = s.IndexOf("\r\n", StringComparison.Ordinal);
            return eol < 0 ? s : s.Substring(0, eol);
        }

        private static async Task Respond(NetworkStream ns, int code, string html)
        {
            byte[] body = Encoding.UTF8.GetBytes(html);
            string head = "HTTP/1.1 " + code + (code == 200 ? " OK" : " Not Found") + "\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + body.Length + "\r\nConnection: close\r\n\r\n";
            byte[] h = Encoding.ASCII.GetBytes(head);
            await ns.WriteAsync(h, 0, h.Length);
            await ns.WriteAsync(body, 0, body.Length);
        }

        private static string Page(string title, string text)
        {
            return "<!doctype html><meta charset=utf-8><title>EasyTierLister</title><body style=\"margin:0;height:100vh;display:grid;place-items:center;background:#111113;color:#F4F4F5;font:16px 'Segoe UI',sans-serif\">"
                + "<div dir=\"auto\" style=\"text-align:center\"><div style=\"font-size:28px;font-weight:700;margin-bottom:8px\">" + title + "</div><div style=\"color:#A1A1AA\">" + text + "</div></div></body>";
        }

        private static string[] OkText(string lang)
        {
            switch (lang)
            {
                case "es": return new[] { "¡Listo!", "Has iniciado sesión. Puedes cerrar esta pestaña y volver a EasyTierLister." };
                case "zh": return new[] { "完成！", "登录成功。可以关闭此标签页并返回 EasyTierLister。" };
                case "ja": return new[] { "完了！", "ログインしました。このタブを閉じて EasyTierLister に戻ってください。" };
                case "ar": return new[] { "تم!", "تم تسجيل الدخول. يمكنك إغلاق علامة التبويب والعودة إلى EasyTierLister." };
                case "ru": return new[] { "Готово!", "Вход выполнен. Можно закрыть вкладку и вернуться в EasyTierLister." };
                case "uk": return new[] { "Готово!", "Вхід виконано. Можна закрити вкладку й повернутися в EasyTierLister." };
                case "kk": return new[] { "Дайын!", "Кіру орындалды. Қойындыны жауып, EasyTierLister-ге оралуға болады." };
                default: return new[] { "Done!", "You are signed in. You can close this tab and return to EasyTierLister." };
            }
        }

        private static string[] CancelText(string lang)
        {
            switch (lang)
            {
                case "es": return new[] { "Inicio de sesión cancelado", "Vuelve a EasyTierLister e inténtalo de nuevo." };
                case "zh": return new[] { "已取消登录", "请返回 EasyTierLister 并重试。" };
                case "ja": return new[] { "ログインがキャンセルされました", "EasyTierLister に戻って、もう一度お試しください。" };
                case "ar": return new[] { "أُلغي تسجيل الدخول", "عُد إلى EasyTierLister وحاول مرة أخرى." };
                case "ru": return new[] { "Вход отменён", "Вернитесь в EasyTierLister и попробуйте ещё раз." };
                case "uk": return new[] { "Вхід скасовано", "Поверніться в EasyTierLister і спробуйте ще раз." };
                case "kk": return new[] { "Кіру тоқтатылды", "EasyTierLister-ге оралып, қайталап көріңіз." };
                default: return new[] { "Sign-in cancelled", "Return to EasyTierLister and try again." };
            }
        }

        public static async Task<object> SignIn(MainForm owner, string lang)
        {
            Load();
            if (string.IsNullOrEmpty(clientId)) throw new InvalidOperationException("Не задан ключ приложения Google (client_id).");
            string verifier = RandomString(48);
            string challenge;
            using (SHA256 sha = SHA256.Create()) challenge = B64Url(sha.ComputeHash(Encoding.ASCII.GetBytes(verifier)));
            string state = RandomString(16);

            TcpListener listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            string redirect = "http://127.0.0.1:" + ((IPEndPoint)listener.LocalEndpoint).Port + "/";
            string code = null, err = null;
            try
            {
                string url = "https://accounts.google.com/o/oauth2/v2/auth?response_type=code"
                    + "&client_id=" + Uri.EscapeDataString(clientId)
                    + "&redirect_uri=" + Uri.EscapeDataString(redirect)
                    + "&scope=" + Uri.EscapeDataString(Scope)
                    + "&code_challenge=" + challenge + "&code_challenge_method=S256"
                    + "&state=" + state + "&access_type=offline&prompt=consent";
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });

                DateTime deadline = DateTime.UtcNow.AddMinutes(5);
                const string TooLong = "Вход не завершён за 5 минут. Попробуйте ещё раз.";
                while (code == null && err == null)
                {
                    TimeSpan left = deadline - DateTime.UtcNow;
                    if (left <= TimeSpan.Zero) throw new TimeoutException(TooLong);
                    Task<TcpClient> accept = listener.AcceptTcpClientAsync();
                    if (await Task.WhenAny(accept, Task.Delay(left)) != accept) throw new TimeoutException(TooLong);
                    using (TcpClient c = accept.Result)
                    {
                        NetworkStream ns = c.GetStream();
                        string line = await ReadRequestLine(ns);   // браузеры иногда открывают «пустые» соединения - их пропускаем
                        if (line == null || !line.StartsWith("GET ")) continue;
                        string path = line.Split(' ')[1];
                        int qi = path.IndexOf('?');
                        Dictionary<string, string> q = ParseQuery(qi < 0 ? "" : path.Substring(qi));
                        // ответ принимаем только с нашим state: чужой запрос на этот порт не может ни войти, ни отменить вход
                        if (q.ContainsKey("state") && q["state"] == state)
                        {
                            if (q.ContainsKey("error")) err = q["error"];
                            else if (q.ContainsKey("code")) code = q["code"];
                        }
                        string[] okText = OkText(lang), cancelText = CancelText(lang);
                        if (code != null) await Respond(ns, 200, Page(okText[0], okText[1]));
                        else if (err != null) await Respond(ns, 200, Page(cancelText[0], cancelText[1]));
                        else await Respond(ns, 404, "");
                    }
                }
            }
            finally { listener.Stop(); }
            if (owner != null) owner.BringToFront2();
            if (err != null) throw new InvalidOperationException(err == "access_denied" ? "Вход отменён." : "Ошибка входа: " + err);

            Dictionary<string, object> tok = await TokenRequest(new Dictionary<string, string> {
                { "code", code }, { "client_id", clientId }, { "redirect_uri", redirect },
                { "grant_type", "authorization_code" }, { "code_verifier", verifier } });
            if (!tok.ContainsKey("refresh_token")) throw new InvalidOperationException("Google не выдал ключ обновления. Попробуйте войти ещё раз.");
            // Google может выдать вход без доступа к Диску, если на странице согласия не отмечена галочка про файлы Диска
            string granted = tok.ContainsKey("scope") && tok["scope"] != null ? tok["scope"].ToString() : "";
            if (granted.IndexOf("drive.file", StringComparison.Ordinal) < 0)
            {
                await RevokeQuiet((string)tok["refresh_token"]);
                throw new InvalidOperationException(NoDriveMessage);
            }
            refreshToken = (string)tok["refresh_token"];
            ApplyAccess(tok);
            email = EmailFromIdToken(tok.ContainsKey("id_token") ? (string)tok["id_token"] : null) ?? email;
            SaveToken();
            return Status();
        }

        public const string NoDriveMessage = "Google не дал доступ к Диску. Войдите ещё раз и на странице Google отметьте все галочки, включая доступ к файлам Google Диска.";

        private static async Task RevokeQuiet(string token)
        {
            try
            {
                using (WebClient wc = new WebClient())
                {
                    wc.Headers[HttpRequestHeader.ContentType] = "application/x-www-form-urlencoded";
                    await wc.UploadStringTaskAsync("https://oauth2.googleapis.com/revoke", "token=" + Uri.EscapeDataString(token));
                }
            }
            catch (Exception) { }
        }

        public static async Task<object> GetToken(bool force)
        {
            Load();
            if (string.IsNullOrEmpty(refreshToken)) return null;
            if (force || accessToken == null || DateTime.UtcNow >= accessExp)
            {
                Dictionary<string, object> tok;
                try
                {
                    tok = await TokenRequest(new Dictionary<string, string> {
                        { "refresh_token", refreshToken }, { "client_id", clientId }, { "grant_type", "refresh_token" } });
                }
                catch (GoogleAuthException ex)
                {
                    if (ex.Error == "invalid_grant" || ex.Error == "invalid_client" || ex.Error == "unauthorized_client") { ClearLocal(); return null; }
                    throw;
                }
                ApplyAccess(tok);
            }
            Dictionary<string, object> r = new Dictionary<string, object>();
            r["token"] = accessToken;
            r["exp"] = (long)(accessExp - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
            r["email"] = email;
            return r;
        }

        public static async Task<object> SignOut()
        {
            Load();
            string t = refreshToken ?? accessToken;
            ClearLocal();
            if (t != null) await RevokeQuiet(t);
            return Status();
        }

        // Забыть вход на этом компьютере (ключи в памяти и файл с ключом)
        private static void ClearLocal()
        {
            refreshToken = null; accessToken = null; email = null; accessExp = DateTime.MinValue;
            try { File.Delete(TokenFile); } catch (Exception) { }
        }

        private static void ApplyAccess(Dictionary<string, object> tok)
        {
            accessToken = (string)tok["access_token"];
            int secs = 3600;
            if (tok.ContainsKey("expires_in")) int.TryParse(tok["expires_in"].ToString(), out secs);
            accessExp = DateTime.UtcNow.AddSeconds(Math.Max(60, secs - 120));
        }

        private static void SaveToken()
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["refresh_token"] = refreshToken;
            d["email"] = email;
            byte[] enc = ProtectedData.Protect(Encoding.UTF8.GetBytes(Json().Serialize(d)), null, DataProtectionScope.CurrentUser);
            Directory.CreateDirectory(Program.Root);
            File.WriteAllBytes(TokenFile, enc);
        }

        private static string EmailFromIdToken(string idToken)
        {
            try
            {
                if (string.IsNullOrEmpty(idToken)) return null;
                string p = idToken.Split('.')[1].Replace('-', '+').Replace('_', '/');
                p = p.PadRight(p.Length + (4 - p.Length % 4) % 4, '=');
                Dictionary<string, object> d = Json().Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(Convert.FromBase64String(p)));
                return d.ContainsKey("email") ? (string)d["email"] : null;
            }
            catch (Exception) { return null; }
        }

        private class GoogleAuthException : Exception
        {
            public string Error;
            public GoogleAuthException(string error, string message) : base(message) { Error = error; }
        }

        private static async Task<Dictionary<string, object>> TokenRequest(Dictionary<string, string> form)
        {
            if (!string.IsNullOrEmpty(clientSecret)) form["client_secret"] = clientSecret;
            StringBuilder body = new StringBuilder();
            foreach (KeyValuePair<string, string> kv in form)
            {
                if (body.Length > 0) body.Append('&');
                body.Append(Uri.EscapeDataString(kv.Key)).Append('=').Append(Uri.EscapeDataString(kv.Value ?? ""));
            }
            string text = null;
            string failure = null;
            using (WebClient wc = new WebClient())
            {
                wc.Encoding = Encoding.UTF8;
                wc.Headers[HttpRequestHeader.ContentType] = "application/x-www-form-urlencoded";
                try { text = await wc.UploadStringTaskAsync("https://oauth2.googleapis.com/token", body.ToString()); }
                catch (WebException ex)
                {
                    if (ex.Response == null) throw new InvalidOperationException("Нет связи с Google: " + ex.Message);
                    using (StreamReader r = new StreamReader(ex.Response.GetResponseStream(), Encoding.UTF8)) failure = r.ReadToEnd();
                }
            }
            if (failure != null)
            {
                string code = "error", desc = failure;
                try
                {
                    Dictionary<string, object> e = Json().Deserialize<Dictionary<string, object>>(failure);
                    if (e.ContainsKey("error")) code = e["error"].ToString();
                    if (e.ContainsKey("error_description")) desc = e["error_description"].ToString();
                }
                catch (Exception) { }
                throw new GoogleAuthException(code, "Google: " + desc);
            }
            return Json().Deserialize<Dictionary<string, object>>(text);
        }
    }

    // Современный диалог выбора папки Windows (IFileOpenDialog), с запасным вариантом FolderBrowserDialog
    internal static class FolderPicker
    {
        [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]
        private class FileOpenDialogRCW { }

        [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IFileDialog
        {
            [PreserveSig] int Show(IntPtr parent);
            void SetFileTypes(uint cFileTypes, IntPtr rgFilterSpec);
            void SetFileTypeIndex(uint iFileType);
            void GetFileTypeIndex(out uint piFileType);
            void Advise(IntPtr pfde, out uint pdwCookie);
            void Unadvise(uint dwCookie);
            void SetOptions(uint fos);
            void GetOptions(out uint pfos);
            void SetDefaultFolder(IShellItem psi);
            void SetFolder(IShellItem psi);
            void GetFolder(out IShellItem ppsi);
            void GetCurrentSelection(out IShellItem ppsi);
            void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);
            void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);
            void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);
            void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);
            void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);
            void GetResult(out IShellItem ppsi);
            void AddPlace(IShellItem psi, int fdap);
            void SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string pszDefaultExtension);
            void Close(int hr);
            void SetClientGuid(ref Guid guid);
            void ClearClientData();
            void SetFilter(IntPtr pFilter);
        }

        [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IShellItem
        {
            void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
            void GetParent(out IShellItem ppsi);
            void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);
            void GetAttributes(uint sfgaoMask, out uint psfgaoAttribs);
            void Compare(IShellItem psi, uint hint, out int piOrder);
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
        private static extern void SHCreateItemFromParsingName(string pszPath, IntPtr pbc, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, out IShellItem ppv);

        public static string Pick(IWin32Window owner, string initial, string title)
        {
            try
            {
                IFileDialog dlg = (IFileDialog)new FileOpenDialogRCW();
                dlg.SetOptions(0x20 | 0x40 | 0x800); // PICKFOLDERS | FORCEFILESYSTEM | PATHMUSTEXIST
                dlg.SetTitle(title);
                dlg.SetOkButtonLabel("Выбрать папку");
                if (!string.IsNullOrEmpty(initial) && Directory.Exists(initial))
                {
                    IShellItem start;
                    SHCreateItemFromParsingName(initial, IntPtr.Zero, typeof(IShellItem).GUID, out start);
                    dlg.SetFolder(start);
                }
                int hr = dlg.Show(owner != null ? owner.Handle : IntPtr.Zero);
                if (hr != 0) return null;
                IShellItem item;
                dlg.GetResult(out item);
                string path;
                item.GetDisplayName(0x80058000, out path); // SIGDN_FILESYSPATH
                return path;
            }
            catch (Exception)
            {
                using (FolderBrowserDialog f = new FolderBrowserDialog())
                {
                    f.Description = title;
                    f.ShowNewFolderButton = true;
                    if (!string.IsNullOrEmpty(initial) && Directory.Exists(initial)) f.SelectedPath = initial;
                    return f.ShowDialog(owner) == DialogResult.OK ? f.SelectedPath : null;
                }
            }
        }
    }
}
