using System.Globalization;
using System.Text.RegularExpressions;

namespace Logbook;

internal sealed class Catalog
{
    static readonly string[] Channels = ["LIVE", "PTU", "TECH-PREVIEW", "EPTU", "HOTFIX", "PREVIEW"];
    public readonly HashSet<string> Branches = new(StringComparer.OrdinalIgnoreCase);
    public string? Active;

    public void Discover()
    {
        foreach (var drive in DriveInfo.GetDrives().Where(d => d.DriveType == DriveType.Fixed && d.IsReady))
        {
            foreach (var root in new[] { "", "Games", "Game", "Program Files", "RSI", "游戏" })
            {
                var path = Path.Combine(drive.RootDirectory.FullName, root);
                foreach (var parent in new[] { "Roberts Space Industries", "" })
                    Detect(Path.Combine(path, parent, "StarCitizen"));
            }
        }
        foreach (var path in Branches.ToArray()) Detect(Directory.GetParent(path)?.FullName);
        if (Active == null)
            Active = Branches.OrderBy(x => File.Exists(Path.Combine(x, "Game.log")) ? 0 : 1)
                .ThenBy(x => Path.GetFileName(x).ToUpperInvariant() == "LIVE" ? 0 : 1).FirstOrDefault();
    }
    static bool HasLogs(string path) => File.Exists(Path.Combine(path, "Game.log")) || Directory.Exists(Path.Combine(path, "logbackups")) || File.Exists(Path.Combine(path, "Data.p4k"));
    string? Detect(string? root)
    {
        if (root == null || !Directory.Exists(root)) return null;
        string? first = null;
        foreach (var channel in Channels)
        {
            var path = Path.Combine(root, channel);
            if (!HasLogs(path)) continue;
            first ??= path;
            Branches.Add(path);
        }
        return first;
    }
    public string AddFolder(string path)
    {
        if (string.Equals(Path.GetFileName(path), "logbackups", StringComparison.OrdinalIgnoreCase)) path = Directory.GetParent(path)!.FullName;
        if (HasLogs(path))
        {
            Detect(Directory.GetParent(path)?.FullName);
            Branches.Add(path);
            return path;
        }
        return Detect(path) ?? Detect(Path.Combine(path, "StarCitizen")) ?? throw new IOException("未找到游戏分支、Game.log 或 logbackups");
    }
    // 仅从游戏安装目录取整车名称。优先同一安装的 LIVE 社区汉化；不信任日志内的路径。
    public static string[] VehicleNames(string? active)
    {
        if (active == null) return [];
        var live = Path.Combine(Directory.GetParent(active)?.FullName ?? active, "LIVE");
        foreach (var dir in new[] { live, active }.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            var ini = Path.Combine(dir, "data", "Localization", "chinese_(simplified)", "global.ini");
            if (!File.Exists(ini)) continue;
            try
            {
                using var file = new FileStream(ini, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                using var reader = new StreamReader(file);
                var entries = new List<string>();
                while (reader.ReadLine() is { } line)
                    if (line.AsSpan().TrimStart().StartsWith("vehicle_Name", StringComparison.OrdinalIgnoreCase))
                        entries.Add(line);
                if (entries.Count > 0) return entries.ToArray();
            }
            catch (Exception err) when (err is IOException or UnauthorizedAccessException)
            {
                // 文件更新或不可读时退回其他可用分支；没有词库仍可打开日志。
                System.Diagnostics.Debug.WriteLine(err.Message);
            }
        }
        return [];
    }

    public bool IsArchive(string path) => Active != null && string.Equals(Path.GetDirectoryName(path), Path.Combine(Active, "logbackups"), StringComparison.OrdinalIgnoreCase) && path.EndsWith(".log", StringComparison.OrdinalIgnoreCase);

    static readonly Regex FileTime = new(@"(\d{1,2} [a-zA-Z]{3} \d{2} \(\d{2} \d{2} \d{2}\))");
    static DateTime StartTime(string path)
    {
        // 文件名可能被改过，优先读取实际备份标记。
        try
        {
            using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1);
            Span<byte> header = stackalloc byte[384];
            var first = System.Text.Encoding.UTF8.GetString(header[..stream.Read(header)]);
            foreach (var source in new[] { first, Path.GetFileName(path) })
                if (DateTime.TryParseExact(FileTime.Match(source).Value, "d MMM yy (HH mm ss)", CultureInfo.InvariantCulture, DateTimeStyles.None, out var marked)) return marked;
            if (DateTime.TryParse(first.Split('>')[0].TrimStart('\uFEFF','<'), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var at)) return at.ToLocalTime();
            return File.GetLastWriteTime(path);
        }
        catch (Exception err) when (err is IOException or UnauthorizedAccessException) { return DateTime.MinValue; }
    }
    public static object[] Archives(string? active)
    {
        if (active == null) return [];
        var backups = Path.Combine(active, "logbackups");
        if (!Directory.Exists(backups)) return [];
        return Directory.EnumerateFiles(backups, "*.log").Select(path => new { path, start = StartTime(path) })
            .OrderByDescending(h => h.start).Select(h => new { h.path, date = h.start == DateTime.MinValue ? "—" : h.start.ToString("yyyy-MM-dd HH:mm:ss") }).ToArray();
    }
}
