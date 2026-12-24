using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;

public class InstallerForm : Form
{
    private TextBox txtPath;
    private Button btnBrowse, btnInstall, btnClose;
    private CheckBox chkDesktop, chkStartMenu, chkLaunch;
    private ProgressBar progressBar;
    private Label lblStatus;
    private bool installed = false;

    private static readonly Color BgRoot = Color.FromArgb(6, 9, 16);
    private static readonly Color BgCard = Color.FromArgb(14, 21, 37);
    private static readonly Color BorderCol = Color.FromArgb(25, 38, 63);
    private static readonly Color Neon = Color.FromArgb(0, 200, 255);
    private static readonly Color TextPrimary = Color.FromArgb(234, 242, 255);
    private static readonly Color TextMuted = Color.FromArgb(142, 163, 195);

    public InstallerForm()
    {
        InitializeUI();
    }

    private void InitializeUI()
    {
        this.Text = "ZMAX Pets Setup — تثبيت البرنامج";
        this.Size = new Size(560, 410);
        this.FormBorderStyle = FormBorderStyle.FixedDialog;
        this.MaximizeBox = false;
        this.StartPosition = FormStartPosition.CenterScreen;
        this.BackColor = BgRoot;
        this.ForeColor = TextPrimary;
        this.Font = new Font("Segoe UI", 9.5f);

        try
        {
            this.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        }
        catch { }

        // Header panel
        var header = new Panel
        {
            Dock = DockStyle.Top,
            Height = 84,
            BackColor = BgCard
        };
        header.Paint += (s, e) =>
        {
            using (var pen = new Pen(Neon, 1.5f))
                e.Graphics.DrawLine(pen, 0, header.Height - 1, header.Width, header.Height - 1);
        };

        var lblTitle = new Label
        {
            Text = "ZMAX Pets  |  معالج التثبيت",
            Font = new Font("Segoe UI", 16f, FontStyle.Bold),
            ForeColor = Neon,
            AutoSize = true,
            Location = new Point(24, 16)
        };
        var lblSub = new Label
        {
            Text = "Install ZMAX Pets • تثبيت رفاق سطح المكتب التفاعليين • Developed by Eyad Alaa",
            Font = new Font("Segoe UI", 8.8f),
            ForeColor = TextMuted,
            AutoSize = true,
            Location = new Point(25, 50)
        };
        header.Controls.Add(lblTitle);
        header.Controls.Add(lblSub);
        this.Controls.Add(header);

        // Install path
        var lblPath = new Label
        {
            Text = "مجلد التثبيت / Installation Folder:",
            ForeColor = TextPrimary,
            AutoSize = true,
            Location = new Point(26, 108)
        };
        this.Controls.Add(lblPath);

        string defaultDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "ZMAX Pets"
        );
        txtPath = new TextBox
        {
            Text = defaultDir,
            Location = new Point(26, 134),
            Width = 410,
            BackColor = Color.FromArgb(9, 13, 22),
            ForeColor = TextPrimary,
            BorderStyle = BorderStyle.FixedSingle
        };
        this.Controls.Add(txtPath);

        btnBrowse = new Button
        {
            Text = "استعراض...",
            Location = new Point(444, 132),
            Width = 86,
            Height = 28,
            BackColor = BgCard,
            ForeColor = TextPrimary,
            FlatStyle = FlatStyle.Flat
        };
        btnBrowse.FlatAppearance.BorderColor = BorderCol;
        btnBrowse.Click += (s, e) =>
        {
            using (var dlg = new FolderBrowserDialog())
            {
                dlg.SelectedPath = txtPath.Text;
                if (dlg.ShowDialog() == DialogResult.OK)
                    txtPath.Text = dlg.SelectedPath;
            }
        };
        this.Controls.Add(btnBrowse);

        // Options
        chkDesktop = new CheckBox
        {
            Text = "إنشاء اختصار على سطح المكتب (Create Desktop shortcut)",
            Checked = true,
            AutoSize = true,
            ForeColor = TextPrimary,
            Location = new Point(26, 178)
        };
        chkStartMenu = new CheckBox
        {
            Text = "إنشاء اختصار في قائمة ابدأ (Create Start Menu shortcut)",
            Checked = true,
            AutoSize = true,
            ForeColor = TextPrimary,
            Location = new Point(26, 206)
        };
        chkLaunch = new CheckBox
        {
            Text = "تشغيل ZMAX Pets بعد اكتمال التثبيت (Launch after setup)",
            Checked = true,
            AutoSize = true,
            ForeColor = TextPrimary,
            Location = new Point(26, 234)
        };
        this.Controls.Add(chkDesktop);
        this.Controls.Add(chkStartMenu);
        this.Controls.Add(chkLaunch);

        // Progress & status
        progressBar = new ProgressBar
        {
            Location = new Point(26, 276),
            Width = 504,
            Height = 16,
            Minimum = 0,
            Maximum = 100,
            Value = 0
        };
        this.Controls.Add(progressBar);

        lblStatus = new Label
        {
            Text = "جاهز للتثبيت — Ready to install.",
            ForeColor = TextMuted,
            AutoSize = true,
            Location = new Point(26, 300)
        };
        this.Controls.Add(lblStatus);

        // Buttons
        btnInstall = new Button
        {
            Text = "تثبيت الآن  |  Install",
            Location = new Point(340, 326),
            Width = 190,
            Height = 36,
            BackColor = Neon,
            ForeColor = Color.FromArgb(4, 16, 28),
            Font = new Font("Segoe UI", 10f, FontStyle.Bold),
            FlatStyle = FlatStyle.Flat,
            Cursor = Cursors.Hand
        };
        btnInstall.FlatAppearance.BorderSize = 0;
        btnInstall.Click += async (s, e) => await StartInstallAsync();
        this.Controls.Add(btnInstall);

        btnClose = new Button
        {
            Text = "إلغاء / Cancel",
            Location = new Point(220, 326),
            Width = 110,
            Height = 36,
            BackColor = BgCard,
            ForeColor = TextPrimary,
            FlatStyle = FlatStyle.Flat,
            Cursor = Cursors.Hand
        };
        btnClose.FlatAppearance.BorderColor = BorderCol;
        btnClose.Click += (s, e) => this.Close();
        this.Controls.Add(btnClose);
    }

    private async Task StartInstallAsync()
    {
        if (installed)
        {
            if (chkLaunch.Checked)
            {
                string exe = Path.Combine(txtPath.Text.Trim(), "ZMAX_Pets.exe");
                if (File.Exists(exe))
                    Process.Start(new ProcessStartInfo(exe) { WorkingDirectory = txtPath.Text.Trim(), UseShellExecute = true });
            }
            this.Close();
            return;
        }

        string targetDir = txtPath.Text.Trim();
        if (string.IsNullOrWhiteSpace(targetDir))
        {
            MessageBox.Show("يرجى اختيار مجلد تثبيت صحيح.", "ZMAX Pets Setup", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        btnInstall.Enabled = false;
        btnBrowse.Enabled = false;
        txtPath.Enabled = false;
        lblStatus.Text = "جاري تجهيز ملفات التثبيت... Extracting files...";

        try
        {
            await Task.Run(() => ExtractPayload(targetDir));

            string exePath = Path.Combine(targetDir, "ZMAX_Pets.exe");
            string iconPath = Path.Combine(targetDir, "assets", "zmax_pets.ico");

            if (chkDesktop.Checked)
            {
                string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                CreateShortcut(Path.Combine(desktop, "ZMAX Pets.lnk"), exePath, targetDir, iconPath);
            }
            if (chkStartMenu.Checked)
            {
                string startMenu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "ZMAX Pets");
                Directory.CreateDirectory(startMenu);
                CreateShortcut(Path.Combine(startMenu, "ZMAX Pets.lnk"), exePath, targetDir, iconPath);
            }

            // Create clean uninstaller script
            string uninstaller = Path.Combine(targetDir, "Uninstall_ZMAX_Pets.bat");
            File.WriteAllText(uninstaller,
                "@echo off\r\n" +
                "echo Uninstalling ZMAX Pets...\r\n" +
                "taskkill /F /IM ZMAX_Pets.exe >nul 2>&1\r\n" +
                "del /F /Q \"%USERPROFILE%\\Desktop\\ZMAX Pets.lnk\" >nul 2>&1\r\n" +
                "rmdir /S /Q \"%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\ZMAX Pets\" >nul 2>&1\r\n" +
                "echo Done! You can safely delete this folder: %~dp0\r\n" +
                "pause\r\n"
            );

            installed = true;
            progressBar.Value = 100;
            lblStatus.ForeColor = Color.FromArgb(0, 230, 160);
            lblStatus.Text = "✓ اكتمل التثبيت بنجاح! Installation complete.";
            btnInstall.Text = "إنهاء  |  Finish";
            btnInstall.Enabled = true;
            btnClose.Visible = false;
        }
        catch (Exception ex)
        {
            lblStatus.ForeColor = Color.FromArgb(255, 77, 109);
            lblStatus.Text = "حدث خطأ أثناء التثبيت: " + ex.Message;
            btnInstall.Enabled = true;
            btnBrowse.Enabled = true;
            txtPath.Enabled = true;
            MessageBox.Show("Installation failed:\n" + ex.Message, "ZMAX Pets Setup", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private void ExtractPayload(string targetDir)
    {
        Directory.CreateDirectory(targetDir);
        string sideZip = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "ZMAX_Pets_Data.zip");
        Stream zipStream = null;
        bool ownStream = false;

        try
        {
            if (File.Exists(sideZip))
            {
                zipStream = File.OpenRead(sideZip);
                ownStream = true;
            }
            else
            {
                var asm = Assembly.GetExecutingAssembly();
                zipStream = asm.GetManifestResourceStream("ZMAX_Pets_Data.zip");
                ownStream = true;
            }

            if (zipStream == null)
                throw new FileNotFoundException("لم يتم العثور على حزمة البيانات ZMAX_Pets_Data.zip بجانب ملف التثبيت.");

            using (var archive = new ZipArchive(zipStream, ZipArchiveMode.Read))
            {
                int total = archive.Entries.Count;
                int done = 0;
                foreach (var entry in archive.Entries)
                {
                    done++;
                    string fullPath = Path.GetFullPath(Path.Combine(targetDir, entry.FullName));
                    if (!fullPath.StartsWith(Path.GetFullPath(targetDir), StringComparison.OrdinalIgnoreCase))
                        continue;

                    if (string.IsNullOrEmpty(entry.Name))
                    {
                        Directory.CreateDirectory(fullPath);
                    }
                    else
                    {
                        Directory.CreateDirectory(Path.GetDirectoryName(fullPath));
                        entry.ExtractToFile(fullPath, true);
                    }

                    if (done % 150 == 0 || done == total)
                    {
                        int pct = Math.Min(98, (int)((done * 98.0) / Math.Max(1, total)));
                        this.BeginInvoke((Action)(() =>
                        {
                            progressBar.Value = pct;
                            lblStatus.Text = string.Format("جاري التثبيت... ({0}%)  {1}/{2}", pct, done, total);
                        }));
                    }
                }
            }
        }
        finally
        {
            if (ownStream && zipStream != null)
                zipStream.Dispose();
        }
    }

    private void CreateShortcut(string lnkPath, string targetExe, string workDir, string iconPath)
    {
        try
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            dynamic shell = Activator.CreateInstance(shellType);
            dynamic shortcut = shell.CreateShortcut(lnkPath);
            shortcut.TargetPath = targetExe;
            shortcut.WorkingDirectory = workDir;
            shortcut.Description = "ZMAX Pets - Interactive Desktop Companions";
            if (File.Exists(iconPath))
                shortcut.IconLocation = iconPath;
            shortcut.Save();
        }
        catch { }
    }

    [STAThread]
    static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new InstallerForm());
    }
}
