using System;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Text;
using System.Linq;

// The desktop and the optional extension share an ephemeral, per-session
// mailbox. The browser asks for permission before it even queries the tab.
static class Sites
{
    const string Key = @"Local\TimeCore-Domain-V2";
    public const string Origin = "chrome-extension://daldncikabeabhdncpelhfjbkalpkkdf/";
    public static MemoryMappedFile Open() => MemoryMappedFile.CreateOrOpen(Key, 1024);

    public static void Request(MemoryMappedViewAccessor m, string browser)
    {
        int next = browser == "chrome" ? 1 : browser == "msedge" ? 2 : 0;
        if (next == 0 || m.ReadInt32(304) != next)
            m.Write(0, 0L);
        m.Write(304, next);
        m.Write(312, next == 0 ? 0L : DateTime.UtcNow.Ticks);
    }
    static string Wanted(MemoryMappedViewAccessor m)
    {
        var dt = DateTime.UtcNow.Ticks - m.ReadInt64(312);
        if (dt < 0 || dt > 3 * TimeSpan.TicksPerSecond)
            return "";
        int n = m.ReadInt32(304);
        return n == 1 ? "chrome" : n == 2 ? "msedge" : "";
    }
    public static bool Connected(MemoryMappedViewAccessor m, string browser)
    {
        var dt = DateTime.UtcNow.Ticks - m.ReadInt64(browser == "chrome" ? 328 : 336);
        return dt >= 0 && dt < 5 * TimeSpan.TicksPerSecond;
    }
    static bool Valid(string host) => host.Length <= 253 && host.All(c => c >= 'a' && c <= 'z' ||
                                                                          c >= '0' && c <= '9' || c == '.' ||
                                                                          c == '-');

    // Reads a Chrome native-messaging frame. Only the two browser labels,
    // ASCII domain names and an empty name (clear) are accepted.
    public static bool ProcessFrame(MemoryMappedViewAccessor mem, BinaryReader input, BinaryWriter output)
    {
        int len = input.ReadInt32();
        if (len < 2 || len > 270)
            return false;
        var bytes = input.ReadBytes(len);
        if (bytes.Length != len || bytes[0] != 34 || bytes[len - 1] != 34)
            return false;
        string value = Encoding.ASCII.GetString(bytes, 1, len - 2);
        if (value == "?chrome" || value == "?msedge")
        {
            mem.Write(value == "?chrome" ? 328 : 336, DateTime.UtcNow.Ticks);
            var answer = Encoding.ASCII.GetBytes("\"" + Wanted(mem) + "\"");
            output.Write(answer.Length);
            output.Write(answer);
            output.Flush();
            return true;
        }
        int p = value.IndexOf(':');
        if (p <= 0 || value.Substring(0, p) != Wanted(mem))
            return true;
        string hostname = value.Substring(p + 1);
        if (!Valid(hostname))
            return true;
        byte[] data = Encoding.ASCII.GetBytes(hostname);
        mem.Write(0, 0L);
        mem.Write(8, data.Length);
        if (data.Length > 0)
            mem.WriteArray(12, data, 0, data.Length);
        mem.Write(0, DateTime.UtcNow.Ticks);
        return true;
    }
#if HOST
    static void Main(string[] args)
    {
        if (args.Length < 1 || args[0] != Origin)
            return;
        try
        {
            using (var shared = Open()) using (var mem = shared.CreateViewAccessor()) using (
                var input = new BinaryReader(
                    Console
                        .OpenStandardInput())) using (var output =
                                                          new BinaryWriter(
                                                              Console
                                                                  .OpenStandardOutput())) while (ProcessFrame(mem,
                                                                                                              input,
                                                                                                              output))
            {
            }
        }
        catch (IOException)
        {
        }
        catch (UnauthorizedAccessException)
        {
        }
    }
#endif
    public static string Read(MemoryMappedViewAccessor mem)
    {
        long time = mem.ReadInt64(0), diff = DateTime.UtcNow.Ticks - time;
        if (diff < 0 || diff > TimeSpan.TicksPerSecond * 3)
            return "";
        int n = mem.ReadInt32(8);
        if (n < 1 || n > 253)
            return "";
        var bytes = new byte[n];
        mem.ReadArray(12, bytes, 0, n);
        string name = Encoding.ASCII.GetString(bytes);
        return mem.ReadInt64(0) == time && Valid(name) ? name : "";
    }
}
