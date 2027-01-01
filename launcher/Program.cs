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
using System.Text.RegularExpressions;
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
        static readonly Stopwatch Boot = Stopwatch.StartNew();
        public static string BootLog = "";
        public static void Mark(string name) { if (ShotPath != null) BootLog += name + "=" + Boot.ElapsedMilliseconds + " "; }
        public static string ScriptPath;
        public static int ShotDelay = 2500;
        public static string ShotLang;
        public static Size ShotSize = new Size(1480, 940);
        public static string ShotUrl;
        public static bool Gpu = true;
        public static bool GpuArg;
        public static int WaitPid;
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
            ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072;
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

                    string[] wh = args[++i].Split('x');
                    int w, h;
                    if (wh.Length == 2 && int.TryParse(wh[0], out w) && int.TryParse(wh[1], out h) && w >= 320 && h >= 240) ShotSize = new Size(w, h);
                }
                else if (args[i] == "--url" && i + 1 < args.Length) ShotUrl = args[++i];
                else if (args[i] == "--gpu" && i + 1 < args.Length) { Gpu = args[++i] != "off"; GpuArg = true; }
                else if (args[i] == "--wait-pid" && i + 1 < args.Length) int.TryParse(args[++i], out WaitPid);
            }

            if (ShotPath != null) Root = DataDir;
            if (!GpuArg) Gpu = ReadSettings().Gpu;

            if (WaitPid > 0)
            {
                try { Process.GetProcessById(WaitPid).WaitForExit(15000); } catch (Exception) {  }
            }

            bool created;
            Mutex mutex = null;
            if (ShotPath == null)
            {
                mutex = new Mutex(true, "TierListApp.SingleInstance", out created);
                if (!created)
                {
                    if (ShowRunning()) return 0;
                    MessageBox.Show(En ? "EasyTierLister is already open." : "EasyTierLister уже открыт.", "EasyTierLister", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return 0;
                }
            }

            WebDir = Path.Combine(ShotPath != null ? Path.Combine(DataDir, "_web") : Root, "web");
            string binDir = Path.Combine(ShotPath != null ? DataDir : Root, "bin");
            Mark("start");
            ExtractResources(WebDir, binDir);
            Mark("extract");
            SetDllDirectory(binDir);

            Updater.Cleanup();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(MainForm.Create());
            GC.KeepAlive(mutex);
            return 0;
        }

        [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr h, int cmd);
        [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr h);

        private static bool ShowRunning()
        {
            try
            {
                Process me = Process.GetCurrentProcess();
                foreach (Process p in Process.GetProcessesByName(me.ProcessName))
                {
                    if (p.Id == me.Id || p.MainWindowHandle == IntPtr.Zero) continue;
                    if (IsIconic(p.MainWindowHandle)) ShowWindow(p.MainWindowHandle, 9);
                    return SetForegroundWindow(p.MainWindowHandle);
                }
            }
            catch (Exception) {  }
            return false;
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
                    catch (IOException) {  }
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

        public class Settings { public bool Gpu = true; public string DownloadDir = null; }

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
                    if (d != null && d.TryGetValue("downloadDir", out v) && v is string && Path.IsPathRooted((string)v)) s.DownloadDir = (string)v;
                }
            }
            catch (Exception) {  }
            return s;
        }

        public static void WriteSettings(Settings s)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["gpu"] = s.Gpu;
            if (!string.IsNullOrEmpty(s.DownloadDir)) d["downloadDir"] = s.DownloadDir;
            Directory.CreateDirectory(Root);
            File.WriteAllText(SettingsPath, new JavaScriptSerializer().Serialize(d), new UTF8Encoding(false));
        }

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

        private static void CloseMain()
        {
            MainForm f = ActiveForm2;
            if (f != null) f.CloseNow();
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
        private bool closeOk, closeAsking;

        protected override async void OnFormClosing(FormClosingEventArgs e)
        {
            if (closeOk || Program.ShotPath != null || web == null || web.CoreWebView2 == null
                || e.CloseReason == CloseReason.WindowsShutDown || e.CloseReason == CloseReason.TaskManagerClosing)
            {
                base.OnFormClosing(e);
                return;
            }
            e.Cancel = true;
            if (closeAsking) return;
            closeAsking = true;
            string r = null;
            try
            {
                Task<string> t = web.CoreWebView2.ExecuteScriptAsync("typeof App !== 'undefined' && App.beforeClose ? App.beforeClose() : 'close'");
                if (await Task.WhenAny(t, Task.Delay(2500)) == t) r = t.Result;
            }
            catch (Exception) { }
            closeAsking = false;
            if (r == null || r.Trim('"') != "wait") CloseNow();
        }

        public void CloseNow()
        {
            closeOk = true;
            BeginInvoke((Action)delegate { Close(); });
        }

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
                DwmSetWindowAttribute(Handle, 20, ref on, 4);
                int round = 2;
                DwmSetWindowAttribute(Handle, 33, ref round, 4);
            }
            catch (Exception) { }
        }

        private async void OnLoadAsync(object sender, EventArgs e)
        {
            try
            {

                Microsoft.Web.WebView2.Core.CoreWebView2EnvironmentOptions opts = new Microsoft.Web.WebView2.Core.CoreWebView2EnvironmentOptions();
                if (!Program.Gpu) opts.AdditionalBrowserArguments = "--disable-gpu --disable-gpu-compositing";
                Exception last = null;
                for (int attempt = 0; attempt < 6; attempt++)
                {
                    try
                    {
                        Microsoft.Web.WebView2.Core.CoreWebView2Environment env =
                            await Microsoft.Web.WebView2.Core.CoreWebView2Environment.CreateAsync(null, Program.DataDir, opts);
                        Program.Mark("env");
                        await web.EnsureCoreWebView2Async(env);
                        Program.Mark("core");
                        last = null;
                        break;
                    }
                    catch (Exception ex2)
                    {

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

            try { await core.Profile.ClearBrowsingDataAsync(Microsoft.Web.WebView2.Core.CoreWebView2BrowsingDataKinds.DiskCache); }
            catch (Exception) { }
            Program.Mark("cache");
            core.SetVirtualHostNameToFolderMapping(Program.Host, Program.WebDir,
                Microsoft.Web.WebView2.Core.CoreWebView2HostResourceAccessKind.Allow);
            core.Settings.IsStatusBarEnabled = false;

            try { core.Settings.IsReputationCheckingRequired = false; } catch (Exception) {  }
            core.Settings.AreDevToolsEnabled = true;
            core.Settings.IsZoomControlEnabled = false;

            core.NewWindowRequested += delegate (object s, Microsoft.Web.WebView2.Core.CoreWebView2NewWindowRequestedEventArgs a)
            {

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

            int crashes = 0;
            core.ProcessFailed += delegate (object s, Microsoft.Web.WebView2.Core.CoreWebView2ProcessFailedEventArgs a)
            {
                if (a.ProcessFailedKind != Microsoft.Web.WebView2.Core.CoreWebView2ProcessFailedKind.RenderProcessExited || ++crashes > 3) return;
                BeginInvoke((Action)delegate { try { core.Reload(); } catch (Exception) { } });
            };
            if (Program.ShotPath != null) core.NavigationCompleted += OnShotNavigationCompleted;

            List<string> query = new List<string>();
            if (Program.ShotLang != null) query.Add("lang=" + Uri.EscapeDataString(Program.ShotLang));
            if (!Program.Gpu) query.Add("gpu=0");
            if (Program.ShotPath != null && Program.ShotUrl != null) core.Navigate(Program.ShotUrl);
            else core.Navigate("https://" + Program.Host + "/index.html" + (query.Count > 0 ? "?" + string.Join("&", query) : ""));
        }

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

        public void BringToFront2()
        {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            TopMost = true; Activate(); TopMost = false;
        }

        private async void OnShotNavigationCompleted(object sender, Microsoft.Web.WebView2.Core.CoreWebView2NavigationCompletedEventArgs e)
        {
            if (shotDone) return;
            shotDone = true;
            Program.Mark("loaded");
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
                log.AppendLine("BOOT: " + Program.BootLog);
                log.AppendLine("MARKS: " + await core.ExecuteScriptAsync("performance.getEntriesByType('mark').map(m => m.name + '=' + Math.round(m.startTime)).join(' ')"));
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

        internal static string Str(Dictionary<string, object> a, string key)
        {
            object v;
            return a.TryGetValue(key, out v) && v != null ? v.ToString() : null;
        }

        private static string PathArg(Dictionary<string, object> a)
        {
            string p = Str(a, "path");
            if (string.IsNullOrEmpty(p) || !Path.IsPathRooted(p)) throw new ArgumentException("A full path is required");
            return Path.GetFullPath(p);
        }

        private static readonly System.Text.RegularExpressions.Regex ImageName =
            new System.Text.RegularExpressions.Regex(@"^img_[A-Za-z0-9_-]{1,64}\.(webp|jpg|jpeg|png|gif|svg|avif|bin)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

        private static string StateFileArg(Dictionary<string, object> a)
        {
            string p = PathArg(a);
            if (!string.Equals(Path.GetFileName(p), "tierlists-state.json", StringComparison.OrdinalIgnoreCase)) throw new ArgumentException("Invalid file");
            return p;
        }

        private static string ImagesDirArg(Dictionary<string, object> a)
        {
            string p = PathArg(a);
            if (!string.Equals(Path.GetFileName(p.TrimEnd('\\')), "images", StringComparison.OrdinalIgnoreCase)) throw new ArgumentException("Invalid folder");
            return p;
        }

        private static string ImageFileArg(Dictionary<string, object> a)
        {
            string p = PathArg(a);
            string dir = Path.GetFileName(Path.GetDirectoryName(p) ?? "");
            if (!string.Equals(dir, "images", StringComparison.OrdinalIgnoreCase) || !ImageName.IsMatch(Path.GetFileName(p))) throw new ArgumentException("Invalid file");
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
                    string p = StateFileArg(a), text = Str(a, "text") ?? "";
                    return Task.Run<object>(() => { WriteAtomic(p, new UTF8Encoding(false).GetBytes(text)); return true; });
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
                    string p = ImageFileArg(a), data = Str(a, "data") ?? "";
                    return Task.Run<object>(() => { WriteAtomic(p, Convert.FromBase64String(data)); return true; });
                }

                case "pickDownloadDir":
                {
                    Program.Settings st = Program.ReadSettings();
                    string picked = FolderPicker.Pick(owner, st.DownloadDir, Str(a, "title") ?? "Where to save images and files");
                    if (string.IsNullOrEmpty(picked)) return st.DownloadDir;
                    st.DownloadDir = picked;
                    Program.WriteSettings(st);
                    return picked;
                }
                case "clearDownloadDir":
                {
                    Program.Settings st = Program.ReadSettings();
                    st.DownloadDir = null;
                    Program.WriteSettings(st);
                    return true;
                }
                case "saveDownload":
                {
                    string dir = Program.ReadSettings().DownloadDir;
                    if (string.IsNullOrEmpty(dir)) return null;
                    Directory.CreateDirectory(dir);
                    string name = Path.GetFileName(Str(a, "name") ?? "");
                    foreach (char ch in Path.GetInvalidFileNameChars()) name = name.Replace(ch, '_');
                    name = name.Trim().TrimStart('.');
                    if (name.Length == 0) name = "EasyTierLister";
                    if (name.Length > 120) name = name.Substring(0, 120);
                    string stem = Path.GetFileNameWithoutExtension(name), ext = Path.GetExtension(name);
                    string target = Path.Combine(dir, name);
                    for (int i = 2; File.Exists(target); i++) target = Path.Combine(dir, stem + " (" + i + ")" + ext);
                    File.WriteAllBytes(target, Convert.FromBase64String(Str(a, "data") ?? ""));
                    return target;
                }
                case "showDownload":
                {

                    string dir = Program.ReadSettings().DownloadDir;
                    string p = PathArg(a);
                    if (!string.IsNullOrEmpty(dir) && File.Exists(p) && p.StartsWith(Path.GetFullPath(dir).TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase))
                        Process.Start("explorer.exe", "/select,\"" + p + "\"");
                    else if (!string.IsNullOrEmpty(dir) && Directory.Exists(dir)) Process.Start("explorer.exe", "\"" + dir + "\"");
                    return true;
                }
                case "pickFolder":
                    return FolderPicker.Pick(owner, Str(a, "initial"), Str(a, "title") ?? "Choose a folder for your tier lists");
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
                    r["downloadDir"] = Program.ReadSettings().DownloadDir;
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
                    return Updater.Restart();
                case "updateCheck":
                    return Task.Run(() => Updater.Check());
                case "updateDownload":
                    { string ver = Str(a, "version"); return Task.Run(() => Updater.Download(ver)); }
                case "updateInstall":
                    return Updater.Install();
                case "setZoom":
                {
                    object v;
                    MainForm f = owner as MainForm;
                    if (f != null && a.TryGetValue("value", out v) && v != null) f.SetZoom(Convert.ToDouble(v, System.Globalization.CultureInfo.InvariantCulture));
                    return true;
                }
                case "closeNow":
                {
                    MainForm f = owner as MainForm;
                    if (f != null) f.CloseNow();
                    return true;
                }
                case "spotifyMeta":
                    { string trackUrl = Str(a, "url"); return Task.Run(() => LinkMeta.Spotify(trackUrl)); }

                case "mediaPlayPause":
                    MediaKeys.PlayPause();
                    return true;
                case "openSpotify":
                    return MediaKeys.OpenSpotify(Str(a, "uri"));

                case "listFonts":

                    return Task.Run<object>(() => FontList.All());
                case "steamMeta":
                    { string appId = Str(a, "id"); return Task.Run(() => LinkMeta.Steam(appId)); }
                case "pageMeta":

                    { string pageUrl = Str(a, "url"); return Task.Run(() => LinkMeta.PageLimited(pageUrl)); }
                case "googleStatus":
                    return GoogleAuth.Status();
                case "googleConfig":
                    GoogleAuth.SaveConfig(Str(a, "json"));
                    return GoogleAuth.Status();
                case "googleSignIn":
                    return GoogleAuth.SignIn(owner as MainForm, Str(a, "lang"));
                case "googleToken":

                    return GoogleAuth.GetToken(Flag(a, "force"));
                case "googleSignOut":
                    return GoogleAuth.SignOut();
                case "removeAppFiles":
                {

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
                    if (Program.ShotPath != null) return "test";
                    Program.WipeAndExit(exe);
                    return true;
                }
                default:
                    throw new ArgumentException("Unknown command: " + cmd);
            }
        }

        private static void WriteAtomic(string path, byte[] data)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            string tmp = path + ".tmp";
            File.WriteAllBytes(tmp, data);
            if (!File.Exists(path)) { File.Move(tmp, path); return; }
            for (int i = 0; ; i++)
            {
                try { File.Replace(tmp, path, null, true); return; }
                catch (IOException ex)
                {
                    int code = Marshal.GetHRForException(ex) & 0xFFFF;

                    if (code == 1 || code == 50 || code == 87) { File.Copy(tmp, path, true); File.Delete(tmp); return; }

                    if (i >= 5) { try { File.Delete(tmp); } catch (Exception) { } throw; }
                }
                Thread.Sleep(200 * (i + 1));
            }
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

            foreach (DriveInfo d in DriveInfo.GetDrives())
            {
                try
                {
                    if (d.DriveType != DriveType.Fixed || !d.IsReady) continue;
                    add("gdrive", "Google Drive", Path.Combine(d.RootDirectory.FullName, "Мой диск"));
                    add("gdrive", "Google Drive", Path.Combine(d.RootDirectory.FullName, "My Drive"));
                }
                catch (Exception) { }
            }
            add("gdrive", "Google Drive", Path.Combine(home, "Google Drive", "My Drive"));
            add("gdrive", "Google Drive", Path.Combine(home, "Google Drive"));
            add("gdrive", "Google Drive", Path.Combine(home, "My Drive"));

            add("onedrive", "OneDrive", Environment.GetEnvironmentVariable("OneDriveConsumer"));
            add("onedrive", "OneDrive (work)", Environment.GetEnvironmentVariable("OneDriveCommercial"));
            add("onedrive", "OneDrive", Environment.GetEnvironmentVariable("OneDrive"));

            add("yandex", "Yandex Disk", Path.Combine(home, "YandexDisk"));
            add("yandex", "Yandex Disk", Path.Combine(home, "Яндекс.Диск"));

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
            add("mailru", "Mail.ru Cloud", Path.Combine(home, "Облако Mail.Ru"));
            return list;
        }
    }

    static class Updater
    {
        const string Repo = "AOHTAIINIA/EasyTierLister";
        const string Api = "https://api.github.com/repos/" + Repo + "/releases/";
        const string Page = "https://github.com/" + Repo + "/releases/tag/";
        const string Dl = "https://github.com/" + Repo + "/releases/download/";
        const string Asset = "EasyTierLister.exe";
        const long MaxSize = 60L * 1024 * 1024;
        static readonly Regex Tag = new Regex(@"^\d{1,3}\.\d{1,3}$");
        static readonly Regex NotesHash = new Regex(@"SHA-256:\s*([0-9A-Fa-f]{64})");
        static string verified, verifiedHash;
        static string swapped;

        static bool Allowed() { return Program.ShotPath == null || Environment.GetEnvironmentVariable("ETL_UPDATE_TEST") == "1"; }
        static bool Flag(Dictionary<string, object> d, string k) { object v; return d.TryGetValue(k, out v) && true.Equals(v); }
        static string Hex(byte[] b) { return BitConverter.ToString(b).Replace("-", ""); }
        static Dictionary<string, object> Ok() { var d = new Dictionary<string, object>(); d["ok"] = true; return d; }
        static Dictionary<string, object> Fail(string why) { var d = new Dictionary<string, object>(); d["ok"] = false; d["error"] = why; return d; }

        static async Task<HttpWebResponse> Get(string url, int ms)
        {
            var req = (HttpWebRequest)WebRequest.Create(url);
            req.UserAgent = "EasyTierLister";
            req.Accept = url.StartsWith(Api) ? "application/vnd.github+json" : "application/octet-stream";
            req.MaximumAutomaticRedirections = 5;
            req.ReadWriteTimeout = 30000;
            Task<WebResponse> t = req.GetResponseAsync();
            if (await Task.WhenAny(t, Task.Delay(ms)) != t) { req.Abort(); throw new TimeoutException(); }
            return (HttpWebResponse)await t;
        }

        static async Task<int> Read(Stream st, byte[] buf, HttpWebResponse resp)
        {
            Task<int> t = st.ReadAsync(buf, 0, buf.Length);
            if (await Task.WhenAny(t, Task.Delay(30000)) != t)
            {
                resp.Close();
                var ignore = t.ContinueWith(x => { var e = x.Exception; });
                throw new TimeoutException();
            }
            return await t;
        }
        static async Task<Dictionary<string, object>> Release(string which)
        {
            using (HttpWebResponse resp = await Get(Api + which, 15000))
            using (Stream st = resp.GetResponseStream())
            using (var mem = new MemoryStream())
            {
                var buf = new byte[16384];
                int n;
                while ((n = await Read(st, buf, resp)) > 0)
                {
                    mem.Write(buf, 0, n);
                    if (mem.Length > 2 * 1024 * 1024) throw new IOException("release info too big");
                }
                return GoogleAuth.Json().Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(mem.ToArray()));
            }
        }

        static Dictionary<string, object> FindExe(Dictionary<string, object> r, string tag)
        {
            object v;
            var list = r.TryGetValue("assets", out v) ? v as System.Collections.IEnumerable : null;
            if (list == null) return null;
            foreach (object o in list)
            {
                var a = o as Dictionary<string, object>;
                if (a != null && Bridge.Str(a, "name") == Asset && Bridge.Str(a, "browser_download_url") == Dl + tag + "/" + Asset) return a;
            }
            return null;
        }

        public static async Task<object> Check()
        {
            if (!Allowed()) return null;
            try
            {
                Dictionary<string, object> r = await Release("latest");
                string tag = Bridge.Str(r, "tag_name");
                if (tag == null || !Tag.IsMatch(tag) || Flag(r, "draft") || Flag(r, "prerelease")) return null;
                var d = new Dictionary<string, object>();
                d["version"] = tag;
                d["url"] = Page + tag;
                d["exe"] = FindExe(r, tag) != null;
                return d;
            }
            catch (Exception) { return null; }
        }

        public static async Task<object> Download(string tag)
        {
            if (!Allowed() || tag == null || !Tag.IsMatch(tag)) return Fail("bad");
            string target = Application.ExecutablePath + ".update";
            bool keep = false;
            try
            {
                Dictionary<string, object> r = await Release("latest");
                if (Bridge.Str(r, "tag_name") != tag || Flag(r, "draft") || Flag(r, "prerelease")) return Fail("notlatest");
                Dictionary<string, object> a = FindExe(r, tag);
                if (a == null) return Fail("noasset");
                object sv;
                long size = a.TryGetValue("size", out sv) && sv != null ? Convert.ToInt64(sv, System.Globalization.CultureInfo.InvariantCulture) : 0;
                if (size <= 0 || size > MaxSize) return Fail("size");

                Match m = NotesHash.Match(Bridge.Str(r, "body") ?? "");
                string fromNotes = m.Success ? m.Groups[1].Value.ToUpperInvariant() : null;
                string dig = Bridge.Str(a, "digest");
                string fromGh = dig != null && dig.StartsWith("sha256:") && dig.Length == 71 ? dig.Substring(7).ToUpperInvariant() : null;
                if (fromNotes == null && fromGh == null) return Fail("nohash");
                if (fromNotes != null && fromGh != null && fromNotes != fromGh) return Fail("hash");
                string want = fromNotes ?? fromGh;

                try { using (File.Create(target)) { } }
                catch (Exception) { return Fail("nowrite"); }

                using (HttpWebResponse resp = await Get(Dl + tag + "/" + Asset, 300000))
                {
                    string host = resp.ResponseUri.Host.ToLowerInvariant();
                    if (resp.ResponseUri.Scheme != "https" || !(host == "github.com" || host.EndsWith(".githubusercontent.com"))) return Fail("host");
                    using (Stream st = resp.GetResponseStream())
                    using (var fs = new FileStream(target, FileMode.Create, FileAccess.Write))
                    using (var sha = SHA256.Create())
                    {
                        var buf = new byte[65536];
                        long total = 0;
                        int n;
                        while ((n = await Read(st, buf, resp)) > 0)
                        {
                            total += n;
                            if (total > MaxSize) return Fail("size");
                            fs.Write(buf, 0, n);
                            sha.TransformBlock(buf, 0, n, null, 0);
                        }
                        sha.TransformFinalBlock(new byte[0], 0, 0);
                        if (Hex(sha.Hash) != want) return Fail("hash");
                    }
                }
                verified = target;
                verifiedHash = want;
                keep = true;
                return Ok();
            }
            catch (Exception) { return Fail("net"); }
            finally
            {
                if (!keep) try { if (File.Exists(target)) File.Delete(target); } catch (Exception) { }
            }
        }

        public static async Task<object> Install()
        {
            string file = verified;
            if (file == null || !File.Exists(file)) return Fail("nofile");

            string got = await Task.Run(() => { using (var sha = SHA256.Create()) using (var fs = File.OpenRead(file)) return Hex(sha.ComputeHash(fs)); });
            if (got != verifiedHash) return Fail("hash");
            string exe = Application.ExecutablePath, old = exe + ".old";
            try
            {
                if (File.Exists(old)) File.Delete(old);
                File.Move(exe, old);
            }
            catch (Exception) { return Fail("move"); }
            try { File.Move(file, exe); }
            catch (Exception)
            {
                try { File.Move(old, exe); } catch (Exception) { }
                return Fail("move");
            }
            verified = null;
            swapped = file;
            return Ok();
        }

        public static bool Restart()
        {
            if (Program.ShotPath != null && swapped != null) return true;
            try { Program.Restart(); return true; }
            catch (Exception)
            {
                if (swapped == null) return false;
                string exe = Application.ExecutablePath;
                try
                {
                    if (File.Exists(exe)) File.Move(exe, swapped);
                    File.Move(exe + ".old", exe);
                    swapped = null;
                }
                catch (Exception) { }
                return false;
            }
        }

        public static void Cleanup()
        {
            string exe = Application.ExecutablePath;
            Task.Run(async () =>
            {
                foreach (string f in new[] { exe + ".old", exe + ".update" })
                    for (int i = 0; i < 10 && File.Exists(f); i++)
                    {
                        bool busy = false;
                        try { File.Delete(f); } catch (Exception) { busy = true; }
                        if (busy) await Task.Delay(1500);
                    }
            });
        }
    }

    static class FontList
    {
        static readonly Regex Kind = new Regex(@"\s*\(OpenType\)\s*$", RegexOptions.IgnoreCase);
        static readonly Regex Style = new Regex(@"(\s+(Regular|Normal|Roman|Book|Italic|Oblique|Bold|Thin|Hairline|Light|Semilight|SemiLight|Medium|Semibold|SemiBold|Demibold|DemiBold|Demi|ExtraBold|Extrabold|UltraBold|ExtraLight|Extralight|UltraLight|Black|Heavy))+$", RegexOptions.IgnoreCase);

        public static string[] All()
        {
            var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            using (var fc = new System.Drawing.Text.InstalledFontCollection())
                foreach (var ff in fc.Families) if (!string.IsNullOrEmpty(ff.Name)) set.Add(ff.Name);
            foreach (var hive in new[] { Microsoft.Win32.Registry.LocalMachine, Microsoft.Win32.Registry.CurrentUser })
            {
                try
                {
                    using (var k = hive.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts"))
                    {
                        if (k == null) continue;
                        foreach (var v in k.GetValueNames())
                        {
                            if (string.IsNullOrEmpty(v) || !Kind.IsMatch(v)) continue;
                            foreach (var part in Kind.Replace(v, "").Split('&'))
                            {
                                var name = part.Trim();
                                if (name.IndexOf(' ') < 0 && name.IndexOf('-') > 0) continue;
                                var fam = Style.Replace(name, "").Trim();
                                if (fam.Length > 1 && fam.Length <= 100) set.Add(fam);
                            }
                        }
                    }
                }
                catch (Exception) {  }
            }
            var list = new List<string>(set);
            list.Sort(StringComparer.OrdinalIgnoreCase);
            return list.ToArray();
        }
    }

    internal static class LinkMeta
    {
        private static readonly Regex SpotifyUrl = new Regex(@"^https://open\.spotify\.com/(?:intl-[a-z]{2}(?:-[a-z]{2})?/)?(track|album|episode|show|playlist|artist)/([A-Za-z0-9]{10,40})", RegexOptions.IgnoreCase);

        public static async Task<object> Spotify(string url)
        {
            Match m = SpotifyUrl.Match(url ?? "");
            if (!m.Success) throw new InvalidOperationException("Not a Spotify link");
            string page = "https://open.spotify.com/" + m.Groups[1].Value.ToLowerInvariant() + "/" + m.Groups[2].Value;
            Dictionary<string, object> r = new Dictionary<string, object>();
            string html;
            using (WebClient wc = new WebClient())
            {
                wc.Encoding = Encoding.UTF8;
                wc.Headers[HttpRequestHeader.UserAgent] = "Mozilla/5.0 (compatible; EasyTierLister)";
                wc.Headers[HttpRequestHeader.AcceptLanguage] = "en";
                try { html = await wc.DownloadStringTaskAsync(page); }
                catch (WebException ex)
                {

                    HttpWebResponse resp = ex.Response as HttpWebResponse;
                    r["status"] = resp != null ? (int)resp.StatusCode : 0;
                    return r;
                }
            }
            r["status"] = 200;
            r["title"] = Meta(html, "og:title");
            r["description"] = Meta(html, "og:description");
            r["image"] = Meta(html, "og:image");
            r["date"] = Meta(html, "music:release_date");
            r["duration"] = Meta(html, "music:duration");
            return r;
        }

        private static readonly Regex SteamId = new Regex(@"^[0-9]{1,10}\z");
        public static async Task<object> Steam(string id)
        {
            if (!SteamId.IsMatch(id ?? "")) throw new InvalidOperationException("Not a Steam game");
            Dictionary<string, object> r = new Dictionary<string, object>();
            string json;
            using (WebClient wc = new WebClient())
            {
                wc.Encoding = Encoding.UTF8;
                wc.Headers[HttpRequestHeader.UserAgent] = "Mozilla/5.0 (compatible; EasyTierLister)";
                try { json = await wc.DownloadStringTaskAsync("https://store.steampowered.com/api/appdetails?l=english&filters=basic,release_date,developers,publishers,genres&appids=" + id); }
                catch (WebException ex)
                {
                    HttpWebResponse resp = ex.Response as HttpWebResponse;
                    r["status"] = resp != null ? (int)resp.StatusCode : 0;
                    return r;
                }
            }
            JavaScriptSerializer js = new JavaScriptSerializer();
            js.MaxJsonLength = int.MaxValue;
            Dictionary<string, object> root = js.DeserializeObject(json) as Dictionary<string, object>;
            Dictionary<string, object> app = root != null && root.ContainsKey(id) ? root[id] as Dictionary<string, object> : null;
            Dictionary<string, object> data = app != null && app.ContainsKey("data") ? app["data"] as Dictionary<string, object> : null;
            if (data == null) { r["status"] = 404; return r; }
            r["status"] = 200;
            r["name"] = data.ContainsKey("name") ? Convert.ToString(data["name"]) : "";
            Dictionary<string, object> rel = data.ContainsKey("release_date") ? data["release_date"] as Dictionary<string, object> : null;
            r["date"] = rel != null && rel.ContainsKey("date") ? Convert.ToString(rel["date"]) : "";
            r["developer"] = Names(data, "developers", null);
            r["publisher"] = Names(data, "publishers", null);
            r["genres"] = Names(data, "genres", "description");
            r["description"] = data.ContainsKey("short_description") ? WebUtility.HtmlDecode(Regex.Replace(Convert.ToString(data["short_description"]), "<[^>]+>", "")).Trim() : "";
            string capsule = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/" + id + "/library_600x900.jpg";
            r["image"] = await Exists(capsule) ? capsule : (data.ContainsKey("header_image") ? Convert.ToString(data["header_image"]) : "");
            return r;
        }

        private static string Names(Dictionary<string, object> data, string key, string field)
        {
            object v;
            if (!data.TryGetValue(key, out v)) return "";
            System.Collections.IEnumerable list = v as System.Collections.IEnumerable;
            if (list == null || v is string) return Convert.ToString(v);
            List<string> names = new List<string>();
            foreach (object x in list)
            {
                Dictionary<string, object> d = x as Dictionary<string, object>;
                string s = d != null ? (field != null && d.ContainsKey(field) ? Convert.ToString(d[field]) : "") : Convert.ToString(x);
                if (!string.IsNullOrEmpty(s) && names.Count < 5) names.Add(s);
            }
            return string.Join(", ", names.ToArray());
        }

        private static readonly Regex UsefulMeta = new Regex("^(?:(?:og|twitter|music|video|article):.+|author|description|datepublished)$");

        public static async Task<object> PageLimited(string url)
        {
            HttpWebRequest[] cur = new HttpWebRequest[1];
            Task<object> t = Page(url, cur);
            if (await Task.WhenAny(t, Task.Delay(15000)) == t) return await t;
            try { if (cur[0] != null) cur[0].Abort(); } catch (Exception) { }
            Dictionary<string, object> r = new Dictionary<string, object>();
            r["status"] = 0;
            return r;
        }

        private static async Task<object> Page(string url, HttpWebRequest[] cur)
        {
            Dictionary<string, object> r = new Dictionary<string, object>();
            Uri u;
            if (!Uri.TryCreate(url ?? "", UriKind.Absolute, out u) || (u.Scheme != "http" && u.Scheme != "https")) throw new InvalidOperationException("Not a link to a page");
            string html = null;
            for (int hop = 0; hop < 4 && html == null; hop++)
            {
                if (!await PublicHost(u.DnsSafeHost)) { r["status"] = 403; return r; }
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(u);
                cur[0] = req;
                req.AllowAutoRedirect = false;
                req.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
                req.Accept = "text/html,application/xhtml+xml";
                req.Headers[HttpRequestHeader.AcceptLanguage] = "en,ru;q=0.8";
                req.Timeout = 10000;
                req.ReadWriteTimeout = 10000;
                req.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
                HttpWebResponse resp;
                try { resp = (HttpWebResponse)await req.GetResponseAsync(); }
                catch (WebException ex)
                {
                    HttpWebResponse er = ex.Response as HttpWebResponse;
                    r["status"] = er != null ? (int)er.StatusCode : 0;
                    if (er != null) er.Close();
                    return r;
                }
                using (resp)
                {
                    int code = (int)resp.StatusCode;
                    if (code >= 300 && code < 400)
                    {
                        string loc = resp.Headers["Location"];
                        Uri next;
                        if (string.IsNullOrEmpty(loc) || !Uri.TryCreate(u, loc, out next) || (next.Scheme != "http" && next.Scheme != "https")) { r["status"] = code; return r; }
                        u = next;
                        continue;
                    }
                    string ct = resp.ContentType ?? "";
                    if (ct.IndexOf("html", StringComparison.OrdinalIgnoreCase) < 0) { r["status"] = 415; return r; }
                    Encoding enc = Encoding.UTF8;
                    Match cs = Regex.Match(ct, "charset=([\\w-]+)", RegexOptions.IgnoreCase);
                    using (Stream st = resp.GetResponseStream())
                    using (MemoryStream ms = new MemoryStream())
                    {
                        byte[] buf = new byte[16384];
                        int n;
                        while (ms.Length < 1500000 && (n = await st.ReadAsync(buf, 0, buf.Length)) > 0) ms.Write(buf, 0, n);
                        byte[] body = ms.ToArray();

                        if (!cs.Success) cs = Regex.Match(Encoding.ASCII.GetString(body, 0, Math.Min(body.Length, 4096)), "<meta[^>]{0,200}charset=[\"']?([\\w-]{2,20})", RegexOptions.IgnoreCase);
                        if (cs.Success) { try { enc = Encoding.GetEncoding(cs.Groups[1].Value); } catch (Exception) { } }
                        html = enc.GetString(body);
                    }
                }
            }
            if (html == null) { r["status"] = 310; return r; }
            r["status"] = 200;
            r["url"] = u.AbsoluteUri;
            PageFields(html, r);
            return r;
        }

        private static readonly Regex LdJson = new Regex("\\btype\\s*=\\s*[\"']?application/ld\\+json", RegexOptions.IgnoreCase);

        private static bool NextTag(string html, string name, ref int pos, out string tag)
        {
            tag = null;
            while (true)
            {
                int i = html.IndexOf("<" + name, pos, StringComparison.OrdinalIgnoreCase);
                if (i < 0) return false;
                int after = i + name.Length + 1;
                if (after < html.Length && (char.IsLetterOrDigit(html[after]) || html[after] == '_')) { pos = after; continue; }
                int end = html.IndexOf('>', after);
                if (end < 0) return false;
                tag = html.Substring(i, end - i + 1);
                pos = end + 1;
                return true;
            }
        }

        private static void PageFields(string html, Dictionary<string, object> r)
        {
            string tag, title = "";
            int pos = 0;
            if (NextTag(html, "title", ref pos, out tag))
            {
                int len = Math.Min(400, html.Length - pos), lt = html.IndexOf('<', pos, len);
                title = html.Substring(pos, lt >= 0 ? lt - pos : len);
            }
            r["title"] = WebUtility.HtmlDecode(title).Trim();
            Dictionary<string, object> meta = new Dictionary<string, object>();
            pos = 0;
            for (int k = 0; k < 500 && meta.Count < 60 && NextTag(html, "meta", ref pos, out tag); k++)
            {
                string key = Attr(tag, "property");
                if (key == "") key = Attr(tag, "name");
                if (key == "") key = Attr(tag, "itemprop");
                key = key.ToLowerInvariant();
                if (!UsefulMeta.IsMatch(key) || meta.ContainsKey(key)) continue;
                string content = Attr(tag, "content");
                if (content != "") meta[key] = content.Length > 2000 ? content.Substring(0, 2000) : content;
            }
            r["meta"] = meta;
            List<object> ld = new List<object>();
            pos = 0;
            while (ld.Count < 3 && NextTag(html, "script", ref pos, out tag))
            {
                if (!LdJson.IsMatch(tag)) continue;
                int close = html.IndexOf("</script", pos, StringComparison.OrdinalIgnoreCase);
                if (close < 0) break;
                string v = html.Substring(pos, close - pos).Trim();
                pos = close;
                if (v.Length > 0 && v.Length <= 60000) ld.Add(v);
            }
            r["jsonld"] = ld;
        }

        private static string Attr(string tag, string name)
        {
            Match m = Regex.Match(tag, "(?:^|\\s)" + name + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)')", RegexOptions.IgnoreCase);
            if (!m.Success) return "";
            return WebUtility.HtmlDecode(m.Groups[2].Success ? m.Groups[2].Value : m.Groups[3].Value).Trim();
        }

        private static async Task<bool> PublicHost(string host)
        {
            IPAddress[] ips;
            try { ips = await Dns.GetHostAddressesAsync(host); }
            catch (Exception) { return false; }
            if (ips.Length == 0) return false;
            foreach (IPAddress ip in ips) if (!IsPublic(ip)) return false;
            return true;
        }

        private static bool IsPublic(IPAddress ip)
        {
            if (IPAddress.IsLoopback(ip)) return false;
            if (ip.AddressFamily == AddressFamily.InterNetworkV6)
            {
                if (ip.IsIPv4MappedToIPv6) return IsPublic(ip.MapToIPv4());
                if (ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || ip.IsIPv6Multicast || ip.Equals(IPAddress.IPv6Any)) return false;
                byte[] b6 = ip.GetAddressBytes();
                return (b6[0] & 0xFE) != 0xFC;
            }
            byte[] b = ip.GetAddressBytes();
            if (b[0] == 0 || b[0] == 10 || b[0] == 127 || b[0] >= 224) return false;
            if (b[0] == 169 && b[1] == 254) return false;
            if (b[0] == 172 && b[1] >= 16 && b[1] <= 31) return false;
            if (b[0] == 192 && b[1] == 168) return false;
            if (b[0] == 100 && b[1] >= 64 && b[1] <= 127) return false;
            return true;
        }

        private static async Task<bool> Exists(string url)
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "HEAD";
                req.UserAgent = "Mozilla/5.0 (compatible; EasyTierLister)";
                using (HttpWebResponse resp = (HttpWebResponse)await req.GetResponseAsync()) return resp.StatusCode == HttpStatusCode.OK;
            }
            catch (WebException) { return false; }
        }

        private static string Meta(string html, string name)
        {
            Match m = Regex.Match(html, "<meta[^>]+(?:property|name)=\"" + Regex.Escape(name) + "\"[^>]*?content=\"([^\"]*)\"", RegexOptions.IgnoreCase);
            return m.Success ? WebUtility.HtmlDecode(m.Groups[1].Value) : "";
        }
    }

    internal static class GoogleAuth
    {
        private const string Scope = "openid email https://www.googleapis.com/auth/drive.file";
        private static string clientId, clientSecret;
        private static string accessToken, refreshToken, email;
        private static DateTime accessExp = DateTime.MinValue;
        private static bool loaded;

        private static string TokenFile { get { return Path.Combine(Program.Root, "google.dat"); } }
        private static string ConfigFile { get { return Path.Combine(Program.Root, "google-client.json"); } }

        internal static JavaScriptSerializer Json()
        {
            JavaScriptSerializer s = new JavaScriptSerializer();
            s.MaxJsonLength = int.MaxValue;
            return s;
        }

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
            if (!ParseConfig(json, out id, out secret)) throw new ArgumentException("The file has no client_id. Download the JSON of a “Desktop app” client.");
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
                case "pl": return new[] { "Gotowe!", "Zalogowano. Możesz zamknąć tę kartę i wrócić do EasyTierLister." };
                case "de": return new[] { "Fertig!", "Du bist angemeldet. Du kannst diesen Tab schließen und zu EasyTierLister zurückkehren." };
                case "et": return new[] { "Valmis!", "Oled sisse logitud. Võid selle vahekaardi sulgeda ja EasyTierListerisse naasta." };
                case "sr": return new[] { "Готово!", "Пријављен си. Можеш да затвориш ову картицу и вратиш се у EasyTierLister." };
                case "cs": return new[] { "Hotovo!", "Jsi přihlášen. Můžeš zavřít tuto kartu a vrátit se do EasyTierLister." };
                case "ko": return new[] { "완료!", "로그인했어요. 이 탭을 닫고 EasyTierLister로 돌아가세요." };
                case "tr": return new[] { "Tamam!", "Giriş yapıldı. Bu sekmeyi kapatıp EasyTierLister'a dönebilirsiniz." };
                case "he": return new[] { "סיימנו!", "התחברתם. אפשר לסגור את הכרטיסייה ולחזור ל-EasyTierLister." };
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
                case "pl": return new[] { "Logowanie anulowane", "Wróć do EasyTierLister i spróbuj ponownie." };
                case "de": return new[] { "Anmeldung abgebrochen", "Kehre zu EasyTierLister zurück und versuche es noch einmal." };
                case "et": return new[] { "Sisselogimine katkestatud", "Naase EasyTierListerisse ja proovi uuesti." };
                case "sr": return new[] { "Пријава је отказана", "Врати се у EasyTierLister и покушај поново." };
                case "cs": return new[] { "Přihlášení zrušeno", "Vrať se do EasyTierLister a zkus to znovu." };
                case "ko": return new[] { "로그인이 취소됐어요", "EasyTierLister로 돌아가서 다시 해 보세요." };
                case "tr": return new[] { "Giriş iptal edildi", "EasyTierLister'a dönüp yeniden deneyin." };
                case "he": return new[] { "ההתחברות בוטלה", "חזרו ל-EasyTierLister ונסו שוב." };
                default: return new[] { "Sign-in cancelled", "Return to EasyTierLister and try again." };
            }
        }

        public static async Task<object> SignIn(MainForm owner, string lang)
        {
            Load();
            if (string.IsNullOrEmpty(clientId)) throw new InvalidOperationException("The Google app key (client_id) is not set.");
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
                const string TooLong = "Sign-in was not completed within 5 minutes. Please try again.";
                while (code == null && err == null)
                {
                    TimeSpan left = deadline - DateTime.UtcNow;
                    if (left <= TimeSpan.Zero) throw new TimeoutException(TooLong);
                    Task<TcpClient> accept = listener.AcceptTcpClientAsync();
                    if (await Task.WhenAny(accept, Task.Delay(left)) != accept) throw new TimeoutException(TooLong);
                    using (TcpClient c = accept.Result)
                    {
                        NetworkStream ns = c.GetStream();
                        string line = await ReadRequestLine(ns);
                        if (line == null || !line.StartsWith("GET ")) continue;
                        string path = line.Split(' ')[1];
                        int qi = path.IndexOf('?');
                        Dictionary<string, string> q = ParseQuery(qi < 0 ? "" : path.Substring(qi));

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
            if (err != null) throw new InvalidOperationException(err == "access_denied" ? "Sign-in cancelled." : "Sign-in error: " + err);

            Dictionary<string, object> tok = await TokenRequest(new Dictionary<string, string> {
                { "code", code }, { "client_id", clientId }, { "redirect_uri", redirect },
                { "grant_type", "authorization_code" }, { "code_verifier", verifier } });
            if (!tok.ContainsKey("refresh_token")) throw new InvalidOperationException("Google did not return a refresh token. Please sign in again.");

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

        public const string NoDriveMessage = "Google did not grant access to Drive. Sign in again and tick every checkbox on the Google page, including access to Google Drive files.";

        private static async Task RevokeQuiet(string token)
        {
            try
            {
                using (WebClient wc = new WebClient())
                {
                    wc.Headers[HttpRequestHeader.ContentType] = "application/x-www-form-urlencoded";
                    await Task.Run(() => wc.UploadString("https://oauth2.googleapis.com/revoke", "token=" + Uri.EscapeDataString(token)));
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
                try { text = await Task.Run(() => wc.UploadString("https://oauth2.googleapis.com/token", body.ToString())); }
                catch (WebException ex)
                {
                    if (ex.Response == null) throw new InvalidOperationException("No connection to Google: " + ex.Message);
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
                dlg.SetOptions(0x20 | 0x40 | 0x800);
                dlg.SetTitle(title);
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
                item.GetDisplayName(0x80058000, out path);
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

    internal static class MediaKeys
    {
        [DllImport("user32.dll")]
        private static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
        private const byte VK_MEDIA_PLAY_PAUSE = 0xB3;
        private const uint KEYEVENTF_EXTENDEDKEY = 0x1, KEYEVENTF_KEYUP = 0x2;
        private static readonly Regex TrackUri = new Regex(@"^spotify:track:[A-Za-z0-9]{10,40}\z");

        public static void PlayPause()
        {
            keybd_event(VK_MEDIA_PLAY_PAUSE, 0, KEYEVENTF_EXTENDEDKEY, UIntPtr.Zero);
            keybd_event(VK_MEDIA_PLAY_PAUSE, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, UIntPtr.Zero);
        }

        public static bool OpenSpotify(string uri)
        {
            if (uri == null || !TrackUri.IsMatch(uri)) return false;

            try { using (var k = Microsoft.Win32.Registry.ClassesRoot.OpenSubKey(@"spotify\shell\open\command")) { if (k == null) return false; } }
            catch (System.Security.SecurityException) { return false; }
            try { Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true }); return true; }
            catch (System.ComponentModel.Win32Exception) { return false; }
        }
    }
}

