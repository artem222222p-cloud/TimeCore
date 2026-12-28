using System;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Linq;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

sealed class Tracker : IDisposable
{
    [StructLayout(LayoutKind.Sequential)]
    struct LastInput
    {
        public uint size, time;
    }
    [DllImport("user32.dll")]
    static extern bool GetLastInputInfo(ref LastInput info);
    [DllImport("user32.dll")]
    static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
    [DllImport("user32.dll")]
    static extern bool EnumWindows(Enumerator callback, IntPtr p);
    delegate bool Enumerator(IntPtr h, IntPtr p);
    [DllImport("user32.dll")]
    static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")]
    static extern IntPtr GetWindow(IntPtr h, uint flag);
    [DllImport("user32.dll")]
    static extern IntPtr OpenInputDesktop(int flags, bool inherit, int rights);
    [DllImport("user32.dll")]
    static extern bool CloseDesktop(IntPtr desk);
    [DllImport("kernel32.dll")]
    static extern ulong GetTickCount64();
    [DllImport("kernel32.dll")]
    static extern IntPtr OpenProcess(int access, bool inherit, uint id);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder name,
                                                 ref int length);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")]
    static extern bool GetProcessTimes(IntPtr p, out long creation, out long exit, out long kernel,
                                       out long user);
    readonly Ledger ledger;
    readonly Store db;
    public Dictionary<string, string> cfg = new Dictionary<string, string>();
    readonly Dictionary<uint, string> open = new Dictionary<uint, string>();
    readonly HashSet<string> skipped = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    readonly HashSet<string> seen = new HashSet<string>();
    readonly Dictionary<string, string> paths = new Dictionary<string, string>();
    readonly Dictionary<string, string> iconCache = new Dictionary<string, string>();
    readonly MemoryMappedFile shared;
    readonly MemoryMappedViewAccessor mem;
    long scan;
    bool checkedBoot;
    public bool Locked, Sleeping;
    public string Current = "";
    public static long Now => DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    public static long Midnight => new DateTimeOffset(DateTime.Today).ToUnixTimeSeconds();
    public bool Paused => Get("paused") == "1";
    public Tracker(Store db)
    {
        this.db = db;
        ledger = new Ledger(db);
        shared = Sites.Open();
        mem = shared.CreateViewAccessor();
        Reload();
    }
    public string Get(string key, string alt = "0") => cfg.TryGetValue(key, out var v) ? v : alt;
    public void Reload()
    {
        iconCache.Clear();
        cfg.Clear();
        foreach (var r in db.Run("SELECT k,v FROM settings WHERE k NOT LIKE 'icon:%'"))
            cfg[r[0]] = r[1];
        skipped.Clear();
        foreach (var s in Get("exclude", "").Split(','))
            skipped.Add(s.Trim());
        open.Clear();
        scan = 0;
        checkedBoot = false;
        Current = "";
    }
    public void Set(string key, string value)
    {
        if (key == "paused")
            Break();
        if (key == "sites" || key == "exclude")
            Sites.Request(mem, "");
        db.Run($"INSERT OR REPLACE INTO settings VALUES({Store.Q(key)},{Store.Q(value)})");
        cfg[key] = value;
        if (key == "exclude" || key == "paused")
            Reload();
    }
    public void Break()
    {
        Sites.Request(mem, "");
        Current = "";
        ledger.Break();
    }
    public void Save() => ledger.Save();
    public bool Connected(string browser) => Sites.Connected(mem, browser);
    public void Dispose()
    {
        Sites.Request(mem, "");
        mem.Dispose();
        shared.Dispose();
    }
    string App(uint id, long now)
    {
        if (id == 0)
            return "";
        IntPtr h = OpenProcess(0x1000, false, id);
        if (h == IntPtr.Zero)
            return "";
        try
        {
            int n = 1024;
            var sb = new StringBuilder(n);
            if (!QueryFullProcessImageName(h, 0, sb, ref n))
                return "";
            string file = sb.ToString(), name = Path.GetFileNameWithoutExtension(file).ToLowerInvariant();
            if (string.IsNullOrEmpty(name) || skipped.Contains(name) || name == "lockapp" ||
                name == "logonui" || name == "shellexperiencehost" || name == "textinputhost")
                return "";
            if (!file.StartsWith(@"\\"))
                paths[name] = file;
            long created, exit, k, u;
            if (GetProcessTimes(h, out created, out exit, out k, out u))
            {
                string token = id + "-" + created;
                if (seen.Add(token))
                {
                    long began = new DateTimeOffset(DateTime.FromFileTimeUtc(created)).ToUnixTimeSeconds();
                    if (began >= now - 15 && began <= now &&
                        db.Run(
                              $"SELECT 1 FROM log WHERE kind='launch' AND name={Store.Q(name)} AND a={began} LIMIT 1")
                                .Count == 0)
                        db.Add("launch", name, began, began + 1);
                }
            }
            return name;
        }
        finally
        {
            CloseHandle(h);
        }
    }
    void Scan(long now)
    {
        var ids = new HashSet<uint>();
        EnumWindows(
            (h, p) =>
            {
                if (IsWindowVisible(h) && GetWindow(h, 4) == IntPtr.Zero)
                {
                    uint id;
                    GetWindowThreadProcessId(h, out id);
                    ids.Add(id);
                }
                return true;
            },
            IntPtr.Zero);
        open.Clear();
        foreach (uint id in ids)
        {
            var app = App(id, now);
            if (app != "")
                open[id] = app;
        }
        scan = now;
    }
    public void Tick()
    {
        if (Paused || Sleeping)
            return;
        long now = Now;
        if (!checkedBoot)
        {
            long boot = now - (long)(GetTickCount64() / 1000);
            if (db.Run($"SELECT 1 FROM log WHERE kind='boot' AND abs(a-{boot})<120 LIMIT 1").Count == 0)
                db.Add("boot", "", boot, boot + 1);
            checkedBoot = true;
        }
        var state = new Dictionary<string, string> { { "pc", "" } };
        Current = "";
        IntPtr desktop = OpenInputDesktop(0, false, 1);
        if (desktop != IntPtr.Zero)
            CloseDesktop(desktop);
        if (Locked || desktop == IntPtr.Zero)
        {
            Sites.Request(mem, "");
            state["lock"] = "";
            ledger.Tick(now, state);
            return;
        }
        uint pid;
        GetWindowThreadProcessId(GetForegroundWindow(), out pid);
        var info = new LastInput { size = 8 };
        int minutes;
        if (!int.TryParse(Get("idle", "5"), out minutes))
            minutes = 5;
        bool idle =
            GetLastInputInfo(ref info) && Ledger.Idle((uint)Environment.TickCount, info.time, minutes);
        if (now - scan >= 10 || now < scan)
        {
            Scan(now);
            if (seen.Count > 10000)
                seen.Clear();
        }
        var name = App(pid, now);
        Sites.Request(mem, !idle && Get("sites") == "1" ? name : "");
        if (idle)
            state["idle"] = "";
        else if (name != "")
        {
            Current = name;
            state["focus"] = name;
            if (Get("sites") == "1" && (name == "chrome" || name == "msedge"))
            {
                string domain = Sites.Read(mem);
                if (domain != "")
                    state["site"] = domain;
            }
        }
        if (Get("background") == "1")
        {
            foreach (var app in open.Values)
                if (app != name)
                    state["bg:" + app] = app;
        }
        ledger.Tick(now, state);
    }
    public Dictionary<string, string> Icons(IEnumerable<string> names)
    {
        var result = new Dictionary<string, string>();
        foreach (var name in names.Take(250))
        {
            if (!iconCache.ContainsKey(name))
            {
                var match = db.Run("SELECT v FROM settings WHERE k=" + Store.Q("icon:" + name));
                if (match.Count > 0)
                    iconCache[name] = match[0][0];
                else if (paths.TryGetValue(name, out var path))
                {
                    try
                    {
                        using (var icon = Icon.ExtractAssociatedIcon(path)) using (
                            var bmp = icon.ToBitmap()) using (var ms = new MemoryStream())
                        {
                            bmp.Save(ms, ImageFormat.Png);
                            iconCache[name] = "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
                            db.Run(
                                $"INSERT OR REPLACE INTO settings VALUES({Store.Q("icon:"+name)},{Store.Q(iconCache[name])})");
                        }
                    }
                    catch (Exception)
                    {
                        iconCache[name] = "";
                    }
                }
            }
            if (iconCache.TryGetValue(name, out var value))
                result[name] = value;
        }
        return result;
    }
}
