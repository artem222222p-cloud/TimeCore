using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.IO;

// Windows 11 ships SQLite. Only constants, integers and quoted strings reach SQL.
sealed class Store : IDisposable
{
    const string Lib = "winsqlite3.dll";
    [DllImport(Lib, EntryPoint = "sqlite3_open16", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern int Open(string path, out IntPtr db);
    [DllImport(Lib)]
    static extern int sqlite3_close(IntPtr db);
    [DllImport(Lib)]
    static extern int sqlite3_prepare16_v2(IntPtr db, [MarshalAs(UnmanagedType.LPWStr)] string sql, int size,
                                           out IntPtr stmt, IntPtr tail);
    [DllImport(Lib)]
    static extern int sqlite3_step(IntPtr stmt);
    [DllImport(Lib)]
    static extern int sqlite3_column_count(IntPtr stmt);
    [DllImport(Lib)]
    static extern IntPtr sqlite3_column_text16(IntPtr stmt, int col);
    [DllImport(Lib)]
    static extern int sqlite3_finalize(IntPtr stmt);
    [DllImport(Lib)]
    static extern IntPtr sqlite3_errmsg16(IntPtr db);
    IntPtr db;
    public static string Q(string value) => "'" + value.Replace("'", "''") + "'";
    public Store(string path, bool queryOnly = false)
    {
        if (Open(path, out db) != 0)
            throw new IOException("Не удалось открыть историю.");
        Run("PRAGMA busy_timeout=3000");
        if (queryOnly)
        {
            Run("PRAGMA query_only=ON");
            return;
        }
        // Dashboard reads do not delay the sampling timer.
        Run("PRAGMA journal_mode=WAL");
        Run("PRAGMA synchronous=NORMAL");
        Run("CREATE TABLE IF NOT EXISTS log(id INTEGER PRIMARY KEY, kind TEXT, name TEXT, a INTEGER, b " +
            "INTEGER)");
        Run("CREATE INDEX IF NOT EXISTS by_end ON log(b)");
        Run("CREATE INDEX IF NOT EXISTS by_kind ON log(kind,a)");
        Run("CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT)");
    }
    public List<string[]> Run(string sql) => new List<string[]>(Query(sql));
    public IEnumerable<string[]> Query(string sql)
    {
        IntPtr stmt;
        if (sqlite3_prepare16_v2(db, sql, -1, out stmt, IntPtr.Zero) != 0)
            throw Error();
        try
        {
            int rc;
            while ((rc = sqlite3_step(stmt)) == 100)
            {
                var row = new string[sqlite3_column_count(stmt)];
                for (int i = 0; i < row.Length; i++)
                    row[i] = Marshal.PtrToStringUni(sqlite3_column_text16(stmt, i));
                yield return row;
            }
            if (rc != 101)
                throw Error();
        }
        finally
        {
            sqlite3_finalize(stmt);
        }
    }
    Exception Error() => new IOException(Marshal.PtrToStringUni(sqlite3_errmsg16(db)));
    public void Dispose()
    {
        if (db != IntPtr.Zero)
            sqlite3_close(db);
        db = IntPtr.Zero;
    }
    public void Transaction(Action work)
    {
        Run("BEGIN IMMEDIATE");
        try
        {
            work();
            Run("COMMIT");
        }
        catch
        {
            Run("ROLLBACK");
            throw;
        }
    }
    public void Add(string kind, string name, long a, long b)
    {
        Run($"INSERT INTO log(kind,name,a,b) VALUES({Q(kind)},{Q(name)},{a},{b})");
    }
    public void Backup(string path)
    {
        if (File.Exists(path))
            throw new IOException("Выбери новое имя файла.");
        Run("VACUUM INTO " + Q(path));
    }
    public void Restore(string path)
    {
        using (var check = new Store(path, true))
        {
            if (check.Run("PRAGMA quick_check") [0][0] != "ok")
                throw new IOException("Повреждённая копия.");
        }
        Run("ATTACH DATABASE " + Q(path) + " AS src");
        try
        {
            if (Run("SELECT name FROM src.sqlite_master WHERE type='table' AND name IN ('log','settings')")
                    .Count != 2)
                throw new IOException("Это не копия Time Core.");
            if (Run("SELECT 1 FROM src.log WHERE kind NOT IN " +
                    "('focus','site','bg','pc','idle','boot','launch','lock') OR name IS NULL OR kind IS " +
                    "NULL OR length(name)>512 OR typeof(a)<>'integer' OR typeof(b)<>'integer' OR a<0 OR " +
                    "b<=a OR b>253402300799 LIMIT 1")
                        .Count > 0 ||
                Run("SELECT 1 FROM src.settings WHERE k IS NULL OR v IS NULL OR length(k)>520 OR " +
                    "length(v)>2097152 LIMIT 1")
                        .Count > 0)
                throw new IOException("В копии есть некорректные данные.");
            Transaction(() =>
                        {
                            Run("DELETE FROM log");
                            Run("INSERT INTO log SELECT id,kind,name,a,b FROM src.log");
                            Run("DELETE FROM settings");
                            Run("INSERT INTO settings SELECT k,v FROM src.settings");
                        });
        }
        finally
        {
            Run("DETACH DATABASE src");
        }
    }
}

// One contiguous row per (kind, name). Keep a short write buffer in RAM.
sealed class Ledger
{
    class SpanRow
    {
        public string Kind, Name;
        public long A, B, Id;
        public bool Dirty = true;
    }
    readonly Store db;
    readonly Dictionary<string, SpanRow> active = new Dictionary<string, SpanRow>();
    readonly List<SpanRow> ended = new List<SpanRow>();
    long last, flush;
    public Ledger(Store db)
    {
        this.db = db;
    }
    public void Break()
    {
        last = 0;
        ended.AddRange(active.Values);
        active.Clear();
        Save();
    }
    public void Tick(long now, Dictionary<string, string> items)
    {
        if (last > 0 && now > last && now - last <= 4)
        {
            foreach (var pair in new Dictionary<string, SpanRow>(active))
            {
                if (!items.ContainsKey(pair.Key) || items[pair.Key] != pair.Value.Name)
                {
                    ended.Add(pair.Value);
                    active.Remove(pair.Key);
                }
            }
            foreach (var pair in items)
            {
                SpanRow r;
                if (!active.TryGetValue(pair.Key, out r))
                {
                    r = new SpanRow { Kind = pair.Key.Split(':')[0], Name = pair.Value, A = last };
                    active[pair.Key] = r;
                }
                r.B = now;
                r.Dirty = true;
            }
        }
        else if (last != now)
            Break();
        last = now;
        if (now - flush >= 10)
        {
            Save();
            flush = now;
        }
    }
    public void Save()
    {
        if (ended.Count + active.Count == 0)
            return;
        var rows = new List<SpanRow>(ended);
        rows.AddRange(active.Values);
        var ids = new Dictionary<SpanRow, long>();
        db.Transaction(() =>
                       {
                           foreach (var r in rows)
                           {
                               if (!r.Dirty)
                                   continue;
                               if (r.Id == 0)
                               {
                                   db.Add(r.Kind, r.Name, r.A, r.B);
                                   ids[r] = long.Parse(db.Run("SELECT last_insert_rowid()") [0][0]);
                               }
                               else
                                   db.Run($"UPDATE log SET b={r.B} WHERE id={r.Id}");
                           }
                       });
        foreach (var entry in ids)
            entry.Key.Id = entry.Value;
        foreach (var row in rows)
            row.Dirty = false;
        ended.Clear();
    }
    public static bool Idle(uint ticks, uint input, int minutes) => minutes > 0 &&
                                                                    unchecked(ticks - input) >=
                                                                        (uint)(minutes * 60000);
}
