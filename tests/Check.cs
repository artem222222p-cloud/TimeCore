using System;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Text;
using System.Collections.Generic;
using System.Linq;
class Check
{
    static int n;
    static void Assert(bool ok, string s)
    {
        if (!ok)
            throw new Exception(s);
        Console.WriteLine("OK " + s);
        n++;
    }
    static string Frame(MemoryMappedViewAccessor mem, string value)
    {
        using (var a = new MemoryStream()) using (var b = new MemoryStream())
        {
            var data = Encoding.ASCII.GetBytes("\"" + value + "\"");
            var w = new BinaryWriter(a);
            w.Write(data.Length);
            w.Write(data);
            a.Position = 0;
            if (!Sites.ProcessFrame(mem, new BinaryReader(a), new BinaryWriter(b)))
                return "invalid";
            b.Position = 0;
            if (b.Length == 0)
                return "";
            var r = new BinaryReader(b);
            return Encoding.ASCII.GetString(r.ReadBytes(r.ReadInt32()));
        }
    }
    public static void Main()
    {
        using (var shared = MemoryMappedFile.CreateNew(null, 1024)) using (var mem =
                                                                               shared.CreateViewAccessor())
        {
            Assert(Frame(mem, "?chrome") == "\"\"", "extension off by default");
            Assert(Sites.Connected(mem, "chrome") && !Sites.Connected(mem, "msedge"),
                   "native bridge heartbeat");
            Sites.Request(mem, "chrome");
            Assert(Frame(mem, "?chrome") == "\"chrome\"", "Chrome requests authorized");
            Frame(mem, "chrome:youtube.com");
            Assert(Sites.Read(mem) == "youtube.com", "domain transfer");
            Frame(mem, "msedge:example.com");
            Assert(Sites.Read(mem) == "youtube.com", "unfocused browser ignored");
            Frame(mem, "chrome:");
            Assert(Sites.Read(mem) == "", "internal pages clear domain");
            Frame(mem, "chrome:user@example.com?something");
            Assert(Sites.Read(mem) == "", "reject URLs and non-host data");
            Sites.Request(mem, "msedge");
            Frame(mem, "msedge:example.com");
            Assert(Sites.Read(mem) == "example.com", "Edge authorized");
            Sites.Request(mem, "");
            Assert(Sites.Read(mem) == "" && Frame(mem, "?chrome") == "\"\"", "pause discards site");
        }
        var path = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString());
        Directory.CreateDirectory(path);
        using (var db = new Store(Path.Combine(path, "дни и часы.db")))
        {
            var ledger = new Ledger(db);
            var a = new Dictionary<string, string> {
                { "focus", "chrome" }, { "site", "video.example" }, { "pc", "" }, { "bg:discord", "discord" }
            };
            for (long i = 86395; i <= 86410; i++)
                ledger.Tick(i, a);
            ledger.Save();
            Assert(db.Run("SELECT * FROM log").Count == 4, "4 independent adjacent signals");
            Assert(db.Run("SELECT sum(b-a) FROM log WHERE kind='focus'") [0][0] == "15",
                   "wall clock duration");
            Assert(db.Run("SELECT sum(min(86400,b)-a) FROM log WHERE kind='focus'") [0][0] == "5",
                   "clipped day");
            a["focus"] = "O'Brien 生成";
            a.Remove("site");
            ledger.Tick(86411, a);
            ledger.Tick(86412, a);
            ledger.Save();
            Assert(db.Run("SELECT name FROM log WHERE kind='focus' ORDER BY a DESC") [0][0] == a["focus"],
                   "unicode and quotes");
            Assert(db.Run("SELECT count(*) FROM log WHERE kind='pc'") [0][0] == "1",
                   "no artificial fragmentation on app switch");
            ledger.Tick(90000, a);
            ledger.Tick(90001, a);
            ledger.Break();
            ledger.Tick(90004, a);
            ledger.Tick(90005, a);
            ledger.Break();
            Assert(db.Run("SELECT sum(b-a) FROM log WHERE kind='focus'") [0][0] == "19",
                   "suspend gap and pause excluded");
            Assert(!Ledger.Idle(100, 50, 0) && !Ledger.Idle(299999, 0, 5) && Ledger.Idle(300000, 0, 5) &&
                       Ledger.Idle(100, uint.MaxValue - 300000, 5),
                   "idle and tick rollover");
            using (var reader = new Store(Path.Combine(path, "дни и часы.db"), true)) using (
                var cursor = reader.Query("SELECT * FROM log").GetEnumerator())
            {
                cursor.MoveNext();
                db.Add("site", "simultaneous", 500, 600);
                Assert(db.Run("SELECT count(*) FROM log WHERE name='simultaneous'") [0][0] == "1",
                       "writer active during history read");
            }
            var copy = Path.Combine(path, "копия.db");
            db.Backup(copy);
            db.Run("DELETE FROM log");
            db.Restore(copy);
            Assert(db.Run("SELECT sum(b-a) FROM log WHERE kind='focus'") [0][0] == "19", "restore");
            File.WriteAllText(Path.Combine(path, "bad"), "wrong");
            try
            {
                db.Restore(Path.Combine(path, "bad"));
                throw new Exception("invalid file accepted");
            }
            catch (IOException)
            {
            }
            Assert(db.Run("SELECT sum(b-a) FROM log WHERE kind='focus'") [0][0] == "19",
                   "invalid backup does not wipe data");
            var span = new Dictionary<string, string> { { "idle", "" } };
            ledger.Tick(92000, span);
            ledger.Tick(92001, span);
            ledger.Break();
            Assert(db.Run("SELECT sum(b-a) FROM log WHERE kind='idle'") [0][0] == "1",
                   "idle recorded independently");
        }
        Directory.Delete(path, true);
        Console.WriteLine(n + " tests passed");
    }
}
