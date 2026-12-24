using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

namespace Logbook;

internal static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new Viewer(args.FirstOrDefault()));
    }
}

internal sealed class Viewer : Form
{
    const string Origin = "https://logbook.local/";
    static readonly Color Ink = Color.FromArgb(8, 8, 9);
    readonly WebView2 view = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Ink };
    readonly System.Windows.Forms.Timer clock = new() { Interval = 800 };
    readonly Catalog catalog = new();
    readonly string? launchFile;
    int generation, listVersion;
    string? file;
    bool live, busy;
    LogReader? reader;
    CoreWebView2 Web => view.CoreWebView2;

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    public Viewer(string? initial)
    {
        launchFile = initial;
        Text = "SC 日志分析器";
        Font = new Font("Microsoft YaHei UI", 9);
        BackColor = Ink;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        var work = Screen.PrimaryScreen!.WorkingArea;
        int Px(int n) => (int)Math.Round(n * DeviceDpi / 96.0);
        Size = new Size(Math.Min(Px(1420), work.Width), Math.Min(Px(895), work.Height));
        MinimumSize = new Size(Math.Min(Px(665), work.Width), Math.Min(Px(480), work.Height));
        Controls.Add(view);
        Shown += Start;
        FormClosed += (_, _) => { clock.Dispose(); generation++; };
        clock.Tick += async (_, _) => { if (live && !busy) await ReadMore(); };
    }

    // 颜色仅作用于本窗口。Windows 10 的标题栏仍遵循系统的强调色设置。
    void ApplyAppearance(bool light)
    {
        BackColor = view.DefaultBackgroundColor = light ? Color.White : Ink;
        int dark = light ? 0 : 1;
        DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int));
        if (OperatingSystem.IsWindowsVersionAtLeast(10, 0, 22000))
        {
            int caption = ColorTranslator.ToWin32(light ? Color.FromArgb(247, 248, 250) : Color.FromArgb(17, 17, 19));
            int text = ColorTranslator.ToWin32(light ? Color.Black : Color.White);
            DwmSetWindowAttribute(Handle, 35, ref caption, sizeof(int));
            DwmSetWindowAttribute(Handle, 36, ref text, sizeof(int));
        }
    }

    async void Start(object? sender, EventArgs args)
    {
        ApplyAppearance(false);
        try
        {
            var cache = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SCLogbook", "WebView");
            var env = await CoreWebView2Environment.CreateAsync(null, cache);
            await view.EnsureCoreWebView2Async(env);
            Web.Settings.AreDefaultContextMenusEnabled = false;
            Web.Settings.AreDevToolsEnabled = false;
            Web.Settings.IsStatusBarEnabled = false;
            Web.Settings.AreBrowserAcceleratorKeysEnabled = false;
            Web.Settings.IsZoomControlEnabled = false;
            Web.Settings.IsPinchZoomEnabled = false;
            Web.Settings.IsGeneralAutofillEnabled = false;
            Web.Settings.IsPasswordAutosaveEnabled = false;
            view.AllowExternalDrop = true;
            Web.NewWindowRequested += (_, e) => e.Handled = true;
            Web.NavigationStarting += (_, e) => e.Cancel = e.Uri != Origin;
            Web.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
            Web.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            Web.WebResourceRequested += (_, e) =>
            {
                var url = new Uri(e.Request.Uri);
                string name = url.AbsolutePath == "/" ? "index.html" : url.AbsolutePath.TrimStart('/');
                var data = url.GetLeftPart(UriPartial.Authority) + "/" == Origin ? Assembly.GetExecutingAssembly().GetManifestResourceStream("web/" + name) : null;
                string type = Path.GetExtension(name) switch { ".html" => "text/html", ".css" => "text/css", ".svg" => "image/svg+xml", _ => "text/javascript" };
                e.Response = data == null ? env.CreateWebResourceResponse(null, 404, "Not Found", "") :
                    env.CreateWebResourceResponse(data, 200, "OK", "Content-Type: " + type + "; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; worker-src 'self' blob:; base-uri 'none'; frame-src 'none'; form-action 'none'");
            };
            Web.WebMessageReceived += Receive;
            Web.Navigate(Origin);
            clock.Start();
        }
        catch (Exception ex)
        {
            MessageBox.Show(this, "无法启动界面，请检查 Microsoft Edge WebView2 运行时。\n" + ex.Message, Text);
            Close();
        }
    }

    void Post(object message)
    {
        if (!IsDisposed && !Disposing) Web.PostWebMessageAsJson(JsonSerializer.Serialize(message));
    }

    async void Receive(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (e.Source != Origin) return;
        try
        {
            using var json = JsonDocument.Parse(e.WebMessageAsJson);
            var data = json.RootElement;
            string Arg(string key) => data.TryGetProperty(key, out var val) ? val.GetString() ?? "" : "";
            switch (Arg("cmd"))
            {
                case "notices":
                    var assembly = Assembly.GetExecutingAssembly();
                    using (var notices = new StreamReader(assembly.GetManifestResourceStream("notices.txt")!))
                    {
                        var version = assembly.GetName().Version?.ToString(3);
                        Post(new { type = "notices", version, text = notices.ReadToEnd() });
                    }
                    break;
                case "appearance":
                    ApplyAppearance(Arg("theme") == "light");
                    break;
                case "ready":
                    catalog.Discover();
                    _ = ListFiles();
                    var initial = File.Exists(launchFile) ? Path.GetFullPath(launchFile) : null;
                    if (initial != null) await Open(initial, "snapshot");
                    else await Current();
                    break;
                case "branch":
                    if (catalog.Branches.Contains(Arg("path"))) await Switch(Arg("path"));
                    break;
                case "folder":
                    using (var picker = new FolderBrowserDialog { Description = "选择游戏分支或 StarCitizen 安装目录", UseDescriptionForTitle = true, ShowNewFolderButton = false, InitialDirectory = catalog.Active ?? "" })
                        if (picker.ShowDialog(this) == DialogResult.OK) await Switch(catalog.AddFolder(picker.SelectedPath));
                    break;
                case "refresh":
                    catalog.Discover();
                    _ = ListFiles();
                    if (file == null) await Current(); else await Open(file, mode, live);
                    break;
                case "current": await Current(); break;
                case "archive":
                    if (catalog.IsArchive(Arg("path"))) await Open(Arg("path"), "archive");
                    break;
                case "browse":
                    using (var picker = new OpenFileDialog { Title = "打开日志快照", Filter = "游戏日志|*.log;*.log.*;*.txt|所有文件|*.*", CheckFileExists = true })
                        if (picker.ShowDialog(this) == DialogResult.OK) await Open(picker.FileName, "snapshot");
                    break;
                case "drop":
                    if (e.AdditionalObjects?.FirstOrDefault() is CoreWebView2File dropped && File.Exists(dropped.Path)) await Open(dropped.Path, "snapshot");
                    else Post(new { type = "error", text = "请拖入一个日志文件" });
                    break;
                case "follow":
                    live = !live;
                    Post(new { type = "follow", live });
                    if (live && file != null && mode != "current") await Open(file, mode, true);
                    break;
                case "save": Save(Arg("ext"), Arg("text")); break;
                case "copy": Clipboard.SetText(Arg("text")); Post(new { type = "notice", text = "已复制" }); break;
                case "image": await ImageAction(Arg("path"), Arg("action")); break;
            }
        }
        catch (Exception ex) { Post(new { type = "error", text = ex.Message }); }
    }

    async Task Switch(string path)
    {
        catalog.Active = path;
        _ = ListFiles();
        await Current();
    }
    async Task ListFiles()
    {
        int version = ++listVersion;
        var active = catalog.Active;
        Post(new { type = "branches", paths = catalog.Branches, active });
        try
        {
            var files = await Task.Run(() => Catalog.Archives(active));
            if (version == listVersion) Post(new { type = "archives", files });
        }
        catch (Exception ex) { if (version == listVersion) Post(new { type = "error", text = ex.Message }); }
    }

    string mode = "current";
    async Task Current()
    {
        if (catalog.Active != null) await Open(Path.Combine(catalog.Active, "Game.log"), "current");
        else if (File.Exists(Path.Combine(AppContext.BaseDirectory, "Game.log"))) await Open(Path.Combine(AppContext.BaseDirectory, "Game.log"), "snapshot");
        else Post(new { type = "empty", text = "请选择游戏目录，或拖入 Game.log" });
    }
    async Task Open(string path, string kind, bool? follow = null)
    {
        file = path;
        mode = kind;
        live = follow ?? kind == "current";
        reader = new LogReader(path);
        lastError = null;
        int id = ++generation;
        var active = catalog.Active;
        busy = true;
        var names = await Task.Run(() => Catalog.VehicleNames(active));
        if (id != generation) return;
        Post(new { type = "file", path, mode, live, generation = id, names });
        await ReadMore();
    }
    string? lastError;
    async Task ReadMore()
    {
        if (reader == null) return;
        busy = true;
        var cursor = reader;
        int id = generation;
        try
        {
            LogReader.Chunk? part;
            do
            {
                part = await Task.Run(cursor.Read);
                if (id != generation) return;
                if (part != null) Post(new { type = "bytes", generation = id, part.reset, part.more, data = part.data, size = part.size });
            } while (part?.more == true);
            lastError = null;
        }
        catch (Exception ex)
        {
            if (id != generation) return;
            var message = ex is FileNotFoundException or DirectoryNotFoundException ? (live ? "等待 Game.log 写入…" : "日志文件已不存在") : ex.Message;
            if (message != lastError) Post(new { type = "unavailable", text = message });
            lastError = message;
        }
        finally { if (id == generation) busy = false; }
    }

    void Save(string ext, string data)
    {
        if (ext is not ("txt" or "csv" or "json")) return;
        using var picker = new SaveFileDialog { Title = "导出所选范围", Filter = $"{ext.ToUpperInvariant()}|*.{ext}", FileName = $"SC-{DateTime.Now:yyyyMMdd-HHmmss}.{ext}" };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        if (string.Equals(picker.FileName, file, StringComparison.OrdinalIgnoreCase) || Path.GetExtension(picker.FileName).ToLowerInvariant() != "." + ext) throw new IOException("请选择新的导出文件名");
        using var output = new StreamWriter(picker.FileName, false, new UTF8Encoding(ext == "csv"));
        output.Write(data);
        Post(new { type = "notice", text = "已导出 " + Path.GetFileName(picker.FileName) });
    }
    async Task ImageAction(string relative, string action)
    {
        var name = Path.GetFileName(relative);
        if (file == null || name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || Path.GetExtension(name).ToLowerInvariant() is not (".jpg" or ".jpeg" or ".png" or ".bmp")) return;
        var parent = Directory.GetParent(file)!;
        if (parent.Name.Equals("logbackups", StringComparison.OrdinalIgnoreCase)) parent = parent.Parent!;
        var path = new[] { parent.FullName, catalog.Active }.Where(s => s != null).Select(s => Path.Combine(s!, "ScreenShots", name)).FirstOrDefault(File.Exists);
        if (action == "preview")
        {
            int id = generation;
            var preview = path == null ? null : await Task.Run(() => {
                using var img = Image.FromFile(path);
                int w = Math.Min(img.Width, 740);
                using var scaled = new Bitmap(img, w, Math.Max(1, (int)(w * (double)img.Height / img.Width)));
                using var stream = new MemoryStream();
                scaled.Save(stream, System.Drawing.Imaging.ImageFormat.Jpeg);
                return Convert.ToBase64String(stream.ToArray());
            });
            if (id == generation) Post(new { type = "preview", relative, preview });
        }
        else if (path == null) Post(new { type = "notice", text = "未在截图目录找到图片" });
        else if (action == "folder") Process.Start("explorer.exe", "/select,\"" + path + "\"");
        else if (action == "open") Process.Start(new ProcessStartInfo(path) { UseShellExecute = true });
    }
}
