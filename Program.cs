using System;
using System.IO;
using System.Linq;
using System.Drawing;
using System.Text;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Win32;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
using Timer = System.Windows.Forms.Timer;

[assembly:AssemblyTitle("Time Core")]
[assembly:AssemblyDescription("Личная статистика приложений Windows")]
[assembly:AssemblyProduct("Time Core")]
[assembly:AssemblyVersion("1.0.0.0")]
[assembly:AssemblyFileVersion("1.0.0.0")]
static class Program
{
    [STAThread]
    static void Main(string[] args)
    {

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var signal = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\TimeCore_Open_109",
                                                out var first))
        {
            if (!first)
            {
                signal.Set();
                return;
            }
            try
            {
                using (var ctx = new Core(signal)) Application.Run(ctx);
            }
            catch (Exception e)
            {
                MessageBox.Show(e.Message, "Time Core", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }
}

sealed class Core : ApplicationContext
{
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    static string root = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TimeCore", "Data");
    static string dbFile = Path.Combine(root, "history.db");
    const string Origin = "https://timecore.local/";
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
    readonly Store db;
    readonly Tracker track;
    readonly NotifyIcon tray;
    readonly Icon logo;
    readonly Timer timer = new Timer { Interval = 1000 };
    readonly EventWaitHandle signal;
    readonly ToolStripMenuItem toggle;
    Form form, widget;
    WebView2 web;
    Label counter;
    long nextWidget, dayStart, today;
    long lastBackground;
    bool faulted, exiting;
    readonly float scale;
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr handle, int attribute, ref int value, int size);
    void PaintFrame()
    {
        bool light = track.Get("theme") == "light";
        if (track.Get("theme") == "system")
        {
            using (var reg = Registry.CurrentUser.OpenSubKey(
                       @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")) light =
                (int)(reg?.GetValue("AppsUseLightTheme", 1) ?? 1) == 1;
        }
        int dark = light ? 0 : 1;
        if (form != null)
            DwmSetWindowAttribute(form.Handle, 20, ref dark, sizeof(int));
        if (widget != null)
        {
            DwmSetWindowAttribute(widget.Handle, 20, ref dark, sizeof(int));
            widget.BackColor = light ? Color.White : Color.FromArgb(27, 28, 35);
            counter.ForeColor = light ? Color.FromArgb(27, 28, 35) : Color.White;
        }
    }
    void RestoreBounds(Form f, string key)
    {
        var s = track.Get(key, "").Split(',');
        if (s.Length != 4 || !int.TryParse(s[0], out int x) || !int.TryParse(s[1], out int y) ||
            !int.TryParse(s[2], out int width) || !int.TryParse(s[3], out int height))
            return;
        if (width < 100 || height < 50 || width > 16384 || height > 16384)
            return;
        var r = new Rectangle(x, y, width, height);
        if (!Screen.AllScreens.Any(m => m.WorkingArea.Contains(r)))
            return;
        f.StartPosition = FormStartPosition.Manual;
        if (key == "windowBounds")
            f.Bounds = r;
        else
            f.Location = r.Location;
    }
    void Remember(Form f, string key)
    {
        var r = f.WindowState == FormWindowState.Normal ? f.Bounds : f.RestoreBounds;
        if (!faulted && !exiting)
            track.Set(key, $"{r.X},{r.Y},{r.Width},{r.Height}");
    }
    public Core(EventWaitHandle signal)
    {
        this.signal = signal;
        using (var g = Graphics.FromHwnd(IntPtr.Zero)) scale = g.DpiX / 96f;
        Directory.CreateDirectory(root);
        db = new Store(dbFile);
        track = new Tracker(db);
        logo = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        var menu = new ContextMenuStrip();
        menu.Items.Add("Открыть Time Core", null, (s, e) => Show());
        toggle = new ToolStripMenuItem();
        toggle.Click += (s, e) => Pause();
        menu.Items.Add(toggle);
        menu.Items.Add("Показать / скрыть виджет", null, (s, e) => Set("widget", widget == null ? "1" : "0"));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Выйти", null, (s, e) => ExitThread());
        tray = new NotifyIcon { Icon = logo, Visible = true, ContextMenuStrip = menu };
        tray.DoubleClick += (s, e) => Show();
        SystemEvents.SessionSwitch += Session;
        SystemEvents.PowerModeChanged += Power;
        SystemEvents.SessionEnding += Ending;
        timer.Tick += (s, e) => Tick();
        timer.Start();
        Sync();
        if (!Environment.GetCommandLineArgs().Contains("--tray"))
            Show();
    }
    void Ending(object s, SessionEndingEventArgs e)
    {
        try
        {
            track.Save();
        }
        catch
        {
        }
    }
    void Power(object s, PowerModeChangedEventArgs e)
    {
        if (e.Mode == PowerModes.StatusChange)
            return;
        track.Sleeping = e.Mode == PowerModes.Suspend;
        track.Break();
    }
    void Session(object s, SessionSwitchEventArgs e)
    {
        if (e.Reason == SessionSwitchReason.SessionLock ||
            e.Reason == SessionSwitchReason.ConsoleDisconnect ||
            e.Reason == SessionSwitchReason.RemoteDisconnect)
            track.Locked = true;
        if (e.Reason == SessionSwitchReason.SessionUnlock || e.Reason == SessionSwitchReason.ConsoleConnect ||
            e.Reason == SessionSwitchReason.RemoteConnect)
            track.Locked = false;
        track.Break();
    }
    void Tick()
    {
        if (signal.WaitOne(0))
            Show();
        try
        {
            if (!faulted)
                track.Tick();
            if (web == null && Tracker.Now % 5 == 0)
                lastBackground = Memory();
            if (counter != null && nextWidget <= Tracker.Now)
            {
                track.Save();
                dayStart = Tracker.Midnight;
                today = long.Parse(db.Run(
                    $"SELECT coalesce(sum(b-max(a,{dayStart})),0) FROM log WHERE kind='focus' AND b>{dayStart}")
                                       [0][0]);
                counter.Text = (track.Paused ? "Ⅱ   " : "Сегодня   ") + (today / 3600) + " ч " +
                               (today / 60 % 60) + " мин";
                nextWidget = Tracker.Now + 10;
            }
        }
        catch (Exception e)
        {
            if (!faulted)
            {
                faulted = true;
                tray.Text = "Time Core · ошибка записи";
                tray.ShowBalloonTip(8000, "Ошибка записи", e.Message, ToolTipIcon.Error);
            }
        }
    }
    void Pause() => Set("paused", track.Paused ? "0" : "1");
    void Set(string key, string value)
    {
        if (key == "startup")
        {
            using (var reg = Registry.CurrentUser.CreateSubKey(RunKey))
            {
                if (value == "1")
                    reg.SetValue("TimeCore", "\"" + Application.ExecutablePath + "\" --tray");
                else
                    reg.DeleteValue("TimeCore", false);
            }
        }
        else
            track.Set(key, value);
        Sync();
        Post(new { message = "Сохранено", reload = true });
    }
    void Sync()
    {
        toggle.Text = track.Paused ? "Продолжить учёт" : "Приостановить";
        tray.Text = track.Paused ? "Time Core · пауза" : "Time Core · учёт включён";
        if (track.Get("widget") == "1" && widget == null)
        {
            widget = new Form { Text = "Time Core · Сегодня",
                                FormBorderStyle = FormBorderStyle.FixedToolWindow,
                                ShowInTaskbar = false,
                                TopMost = true,
                                StartPosition = FormStartPosition.Manual,
                                BackColor = Color.FromArgb(27, 28, 35),
                                ClientSize = new Size((int)(220 * scale), (int)(56 * scale)) };
            var area = Screen.PrimaryScreen.WorkingArea;
            widget.Location = new Point(area.Right - widget.Width - 24, area.Bottom - widget.Height - 24);
            RestoreBounds(widget, "widgetBounds");
            counter = new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter,
                                  ForeColor = Color.White, Font = new Font("Segoe UI", 13) };
            counter.DoubleClick += (s, e) => Show();
            widget.Controls.Add(counter);
            widget.FormClosing += (s, e) => Remember((Form)s, "widgetBounds");
            widget.FormClosed += (s, e) =>
            {
                counter = null;
                widget = null;
                if (e.CloseReason == CloseReason.UserClosing && track.Get("widget") == "1")
                    Set("widget", "0");
            };
            nextWidget = 0;
            widget.Show();
        }
        else if (track.Get("widget") != "1" && widget != null)
            widget.Close();
        PaintFrame();
    }
    async void Show()
    {
        if (form != null)
        {
            if (form.WindowState == FormWindowState.Minimized)
                form.WindowState = FormWindowState.Normal;
            form.Activate();
            return;
        }
        var bounds = Screen.PrimaryScreen.WorkingArea;
        var f = form = new Form { Text = "Time Core",
                                  Icon = logo,
                                  StartPosition = FormStartPosition.CenterScreen,
                                  BackColor = Color.FromArgb(16, 17, 21),
                                  MinimumSize = new Size(Math.Min(bounds.Width, (int)(780 * scale)),
                                                         Math.Min(bounds.Height, (int)(530 * scale))),
                                  Size = new Size(Math.Min(bounds.Width, (int)(1460 * scale)),
                                                  Math.Min(bounds.Height, (int)(1020 * scale))) };
        RestoreBounds(f, "windowBounds");
        f.FormClosing += (s, e) =>
        {
            Remember(f, "windowBounds");
            if (!exiting && e.CloseReason == CloseReason.UserClosing && track.Get("trayHelp") != "1" &&
                !faulted)
            {
                tray.ShowBalloonTip(
                    5000, "Time Core остался в трее",
                    "Дважды нажми значок, чтобы вернуть окно. Для полного выхода открой меню правой кнопкой.",
                    ToolTipIcon.Info);
                track.Set("trayHelp", "1");
            }
        };
        var w = web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = f.BackColor };
        f.Controls.Add(w);
        f.FormClosed += (s, e) =>
        {
            pending?.Cancel();
            web = null;
            form = null;
            w.Dispose();
        };
        f.Show();
        PaintFrame();
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(root, "WebView"));
            if (w.IsDisposed)
                return;
            await w.EnsureCoreWebView2Async(env);
            if (w.IsDisposed)
                return;
            var core = w.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsZoomControlEnabled = false;
            core.SetVirtualHostNameToFolderMapping("timecore.local",
                                                   Path.Combine(Application.StartupPath, "ui"),
                                                   CoreWebView2HostResourceAccessKind.DenyCors);
            core.NavigationStarting += (s, e) =>
            {
                if (e.Uri != Origin + "index.html")
                    e.Cancel = true;
            };
            core.NewWindowRequested += (s, e) => e.Handled = true;
            core.WebMessageReceived += (s, e) =>
            {
                if (e.Source != Origin + "index.html" || web != w)
                    return;
                string msg = e.WebMessageAsJson;
                // Native dialogs must run outside the WebView message callback.
                f.BeginInvoke((Action)(() =>
                                       {
                                           if (web == w)
                                               Handle(msg);
                                       }));
            };
            core.Navigate(Origin + "index.html");
        }
        catch (Exception e)
        {
            if (!f.IsDisposed)
            {
                MessageBox.Show("Для окна нужен Microsoft Edge WebView2 Runtime.\n" + e.Message, "Time Core");
                f.Close();
            }
        }
    }
    void Post(object message)
    {
        web?.CoreWebView2?.PostWebMessageAsJson(json.Serialize(message));
    }
    long Memory()
    {
        long bytes = 0;
        using (var p = Process.GetCurrentProcess()) bytes = p.WorkingSet64;
        try
        {
            foreach (var host in Process.GetProcessesByName("TimeCore.Sites"))
            {
                using (host)
                {
                    if (!host.HasExited)
                        bytes += host.WorkingSet64;
                }
            }
        }
        catch (Exception)
        {
        }
        try
        {
            if (web?.CoreWebView2 != null)
                foreach (var info in web.CoreWebView2.Environment.GetProcessInfos())
                {
                    try
                    {
                        using (var p = Process.GetProcessById(info.ProcessId)) bytes += p.WorkingSet64;
                    }
                    catch (ArgumentException)
                    {
                    }
                }
        }
        catch (Exception)
        {
        }
        return bytes / 1048576;
    }
    CancellationTokenSource pending;
    // Keep collection on the UI timer while large histories are being read.
    async void Read(Dictionary<string, object> args)
    {
        var target = web;
        pending?.Cancel();
        var cts = pending = new CancellationTokenSource();
        var token = cts.Token;
        try
        {
            track.Save();
            long a = Convert.ToInt64(args["a"]), b = Convert.ToInt64(args["b"]);
            int view = Convert.ToInt32(args["page"]);
            var kinds = new[] { "'focus','idle','launch'",
                                "'focus','launch','bg'",
                                "'focus','idle'",
                                "'focus'",
                                "'site'",
                                "'focus'",
                                "'focus','lock','pc','boot'",
                                "'none'" };
            string clause = $"WHERE b>{a} AND a<{b} AND kind IN ({kinds[view]})";
            var cfg = new Dictionary<string, string>(track.cfg);
            using (var reg = Registry.CurrentUser.OpenSubKey(RunKey)) cfg["startup"] =
                reg?.GetValue("TimeCore") == null ? "0" : "1";
            string first = db.Run("SELECT min(a) FROM log WHERE kind='focus'") [0][0];
            var names = new HashSet<string>();
            string rows = await Task.Run(
                () =>
                {
                    var sb = new StringBuilder("[");
                    var serializer = new JavaScriptSerializer();
                    using (var history = new Store(dbFile, true))
                    {
                        var query = $"SELECT kind,name,a,b FROM log {clause} ORDER BY a";
                        foreach (var row in history.Query(query))
                        {
                            token.ThrowIfCancellationRequested();
                            if (view <= 2 && (row[0] == "focus" || row[0] == "bg"))
                                names.Add(row[1]);
                            if (sb.Length > 1)
                                sb.Append(',');
                            sb.Append(serializer.Serialize(row));
                        }
                    }
                    return sb.Append(']').ToString();
                },
                token);
            if (token.IsCancellationRequested || target != web)
                return;
            var icons = track.Icons(names);
            string metadata = json.Serialize(
                new { chrome = track.Connected("chrome"), msedge = track.Connected("msedge"), id = args["id"],
                      animate = args["animate"], cfg, icons, ram = Memory(), backgroundRam = lastBackground,
                      dbSize = new FileInfo(dbFile).Length +
                               (File.Exists(dbFile + "-wal") ? new FileInfo(dbFile + "-wal").Length : 0),
                      first, faulted });
            target.CoreWebView2.PostWebMessageAsJson(metadata.Substring(0, metadata.Length - 1) +
                                                     ",\"rows\":" + rows + "}");
        }
        catch (OperationCanceledException)
        {
        }
        catch (Exception e)
        {
            if (web == target)
                Post(new { message = "Не удалось загрузить историю · " + e.Message });
        }
        finally
        {
            if (pending == cts)
                pending = null;
            cts.Dispose();
        }
    }
    void Handle(string msg)
    {
        try
        {
            var req = json.Deserialize<Dictionary<string, object>>(msg);
            var args = req["value"] as Dictionary<string, object>;
            switch ((string)req["cmd"])
            {
            case "read":
                Read(args);
                break;
            case "set": {
                var key = (string)args["key"];
                var value = (string)args["value"];
                if (key.Length > 300 || value.Length > 4000)
                    break;
                if (!"paused idle theme accent motion exclude sites widget startup background".Split(' ')
                         .Contains(key) &&
                    !key.StartsWith("cat:"))
                    break;
                Set(key, value);
                break;
            }
            case "eraseSites":
                if (MessageBox.Show(form,
                                    "Удалить всю историю сайтов? Статистика приложений и браузеров " +
                                    "останется. Отменить удаление нельзя.",
                                    "Time Core", MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
                                    MessageBoxDefaultButton.Button2) == DialogResult.Yes)
                {
                    track.Break();
                    db.Run("DELETE FROM log WHERE kind='site'");
                    Post(new { message = "История сайтов удалена", reload = true });
                }
                break;
            case "idea":
            case "bug":
            case "contact": {
                const string chat = "https://t.me/Normals_people";
                var kind = (string)req["cmd"];
                string draft = kind == "idea" ? "Идея для Time Core 1.0\n\nЧто хочу добавить и зачем: "
                               : kind == "bug"
                                   ? "Ошибка в Time Core 1.0\n\nЧто я сделал: \nЧто ожидал: \nЧто произошло: "
                                   : "";
                string link = draft.Length == 0 ? chat : chat + "?text=" + Uri.EscapeDataString(draft);
                Process.Start(new ProcessStartInfo(link) { UseShellExecute = true });
                break;
            }
            case "copyPath":
                Clipboard.SetText(Path.Combine(Application.StartupPath, "ext"));
                Post(new { message = "Путь к папке ext скопирован" });
                break;
            case "folder":
                Process.Start("explorer.exe", "\"" + Path.Combine(Application.StartupPath, "ext") + "\"");
                break;
            case "backup":
            case "export":
            case "restore":
                Files((string)req["cmd"]);
                break;
            }
        }
        catch (Exception e)
        {
            Post(new { message = "Ошибка · " + e.Message });
        }
    }
    void Files(string action)
    {
        track.Save();
        if (action == "restore")
        {
            using (var d = new OpenFileDialog { Filter = "Time Core (*.db)|*.db" })
            {
                if (d.ShowDialog(form) != DialogResult.OK)
                    return;
                if (Path.GetFullPath(d.FileName).Equals(dbFile, StringComparison.OrdinalIgnoreCase))
                    throw new IOException("Выбери резервную копию, а не текущую базу.");
                if (MessageBox.Show(form,
                                    "Заменить текущую историю и настройки? Будет сохранена копия текущей " +
                                    "базы. Открывай только собственные резервные копии.",
                                    "Восстановление", MessageBoxButtons.YesNo,
                                    MessageBoxIcon.Question) != DialogResult.Yes)
                    return;
                track.Break();
                db.Backup(Path.Combine(root, "before-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".db"));
                db.Restore(d.FileName);
                track.Reload();
                Sync();
                Post(new { message = "История восстановлена", reload = true });
            }
            return;
        }
        bool csv = action == "export";
        using (var d =
                   new SaveFileDialog { Filter = csv ? "CSV (*.csv)|*.csv" : "Time Core (*.db)|*.db",
                                        FileName = "TimeCore-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") })
        {
            if (d.ShowDialog(form) != DialogResult.OK)
                return;
            if (csv)
            {
                if (!Path.GetExtension(d.FileName).Equals(".csv", StringComparison.OrdinalIgnoreCase))
                    throw new IOException("Выбери другое имя.");
                using (var output = new StreamWriter(d.FileName, false, new UTF8Encoding(true)))
                {
                    output.WriteLine("Тип;Программа;Начало;Конец;Секунды");
                    foreach (var row in db.Query("SELECT kind,name,a,b FROM log ORDER BY a"))
                    {
                        long a = long.Parse(row[2]), b = long.Parse(row[3]);
                        output.WriteLine(Csv(row[0]) + ";" + Csv(row[1]) + ";" +
                                         DateTimeOffset.FromUnixTimeSeconds(a).LocalDateTime.ToString("s") +
                                         ";" +
                                         DateTimeOffset.FromUnixTimeSeconds(b).LocalDateTime.ToString("s") +
                                         ";" + (b - a));
                    }
                }
            }
            else
                db.Backup(d.FileName);
            Post(new { message = "Файл сохранён" });
        }
    }
    static string Csv(string s)
    {
        if (s.Length > 0 && "=+-@\t\r\n".Contains(s[0]))
            s = "'" + s;
        return "\"" + s.Replace("\"", "\"\"") + "\"";
    }
    protected override void ExitThreadCore()
    {
        exiting = true;
        timer.Stop();
        SystemEvents.SessionSwitch -= Session;
        SystemEvents.PowerModeChanged -= Power;
        SystemEvents.SessionEnding -= Ending;
        tray.Visible = false;
        tray.Dispose();
        form?.Close();
        widget?.Dispose();
        try
        {
            track.Save();
        }
        catch (IOException)
        {
        }
        track.Dispose();
        db.Dispose();
        logo.Dispose();
        base.ExitThreadCore();
    }
}
