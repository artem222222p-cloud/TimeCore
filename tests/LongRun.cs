using System;
using System.IO;
using System.Diagnostics;
using System.Collections.Generic;
class Load
{
    static void Main()
    {
        var sw = Stopwatch.StartNew();
        var dir = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString());
        Directory.CreateDirectory(dir);
        var path = Path.Combine(dir, "history.db");
        using (var db = new Store(path))
        {
            var ledger = new Ledger(db);
            long now = 1700000000;
            var daily = new Dictionary<string, string> { { "pc", "" },
                                                         { "focus", "steam" },
                                                         { "bg:discord", "discord" } };
            // Simulate an 8-hour day with 480 foreground sessions.
            for (int i = 0; i <= 28800; i++)
            {
                daily["focus"] = (i / 60) % 2 == 0 ? "steam" : "chrome";
                ledger.Tick(now + i, daily);
            }
            ledger.Break();
            if (db.Run("SELECT sum(b-a) FROM log WHERE kind='focus'") [0][0] != "28800")
                throw new Exception();
            Console.WriteLine("28800 seconds OK, elapsed ms " + sw.ElapsedMilliseconds);
            var prior = sw.ElapsedMilliseconds;
            db.Transaction(() =>
                           {
                               for (int d = 1; d < 365; d++)
                               {
                                   var t = now + d * 86400;
                                   for (int i = 0; i < 500; i++)
                                   {
                                       db.Add("focus", i % 2 == 0 ? "discord" : "chrome", t + 60 * i,
                                              t + 60 * i + 59);
                                   }
                               }
                           });
            Console.WriteLine("Year of history inserted in ms " + (sw.ElapsedMilliseconds - prior));
            var elapsed = sw.ElapsedMilliseconds;
            long total = 0;
            using (var reader = new Store(path, true))
            {
                foreach (var row in reader.Query(
                             "SELECT kind,name,a,b FROM log WHERE kind='focus' ORDER BY a"))
                    total += long.Parse(row[3]) - long.Parse(row[2]);
            }
            if (total != 28800 + 364 * 500 * 59)
                throw new Exception();
            Console.WriteLine("Year read ms " + (sw.ElapsedMilliseconds - elapsed));
            Console.WriteLine("Sessions " + db.Run("SELECT count(*) FROM log WHERE kind='focus'") [0][0]);
            var copy = Path.Combine(dir, "test.db");
            db.Backup(copy);
            db.Run("DELETE FROM log");
            db.Restore(copy);
            if (long.Parse(db.Run("SELECT sum(b-a) FROM log WHERE kind='focus'") [0][0]) != total)
                throw new Exception();
            Console.WriteLine("Roundtrip OK. Size bytes " + new FileInfo(copy).Length);
        }
        Directory.Delete(dir, true);
    }
}
