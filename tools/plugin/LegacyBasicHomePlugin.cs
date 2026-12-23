using System;
using System.Collections.Generic;
using System.Xml;
using System.Windows.Forms;
using MediaPortal.Configuration;
using MediaPortal.GUI.Library;

[assembly: MediaPortal.Common.Utils.CompatibleVersion("1.39.0.0", "1.39.0.0")]

namespace ProcessPlugins.LegacyBasicHomePlugin
{
    public class LegacyBasicHomePlugin : IPlugin, ISetupForm
    {
        private class MenuEntry
        {
            public string Name;
            public int Hyperlink;
            public string Background;
            public string RecentMedia;
            public List<MenuEntry> Children = new List<MenuEntry>();
        }

        private const string ConfigFileMaya = "MayaSkin.xml";
        private const string ConfigFileReflex = "ReflexSkin.xml";
        private const int BasicHomeWindow = 35;

        private readonly List<MenuEntry> entries = new List<MenuEntry>();
        private bool isReflex;
        private bool isMayaHd;
        private int pointer;
        private int previousPointer;
        private bool submenuActive;
        private int submenuIndex;
        private int imageToggle;
        private bool started;
        private Timer focusTimer;
        private bool focusedOnce;

        private static string Property(MenuEntry e, string name)
        {
            return e.Name ?? "";
        }

        private static void SetProp(string name, string value)
        {
            if (string.IsNullOrEmpty(value)) value = " ";
            GUIPropertyManager.SetProperty(name, value);
        }

        private static void SetBlank(string name)
        {
            GUIPropertyManager.SetProperty(name, "");
        }

        private string SkinName()
        {
            try
            {
                string path = Config.GetFile(Config.Dir.Config, "MediaPortal.xml");
                XmlDocument doc = new XmlDocument();
                doc.Load(path);
                XmlNode node = doc.SelectSingleNode("/profile/section[@name='skin']/entry[@name='name']");
                if (node != null) return node.InnerText;
            }
            catch { }
            return "";
        }

        private static string EntryValue(XmlNode section, string key, string def)
        {
            if (section == null) return def;
            XmlNode node = section.SelectSingleNode("entry[@name='" + key + "']");
            return node == null ? def : node.InnerText;
        }

        private static int EntryInt(XmlNode section, string key, int def)
        {
            int v;
            return int.TryParse(EntryValue(section, key, def.ToString()), out v) ? v : def;
        }

        private void LoadConfig()
        {
            string skin = SkinName();
            isReflex = skin.IndexOf("Reflex", StringComparison.OrdinalIgnoreCase) >= 0;
            isMayaHd = skin.IndexOf("MayaHD", StringComparison.OrdinalIgnoreCase) >= 0;
            if (!isReflex && skin.IndexOf("Maya", StringComparison.OrdinalIgnoreCase) < 0) return;

            string file = isReflex ? ConfigFileReflex : ConfigFileMaya;
            string path = Config.GetFile(Config.Dir.Config, file);
            if (!System.IO.File.Exists(path)) return;

            XmlDocument doc = new XmlDocument();
            doc.Load(path);
            string mainSection = isReflex ? "ReflexBasicHome" : "MayaBasicHome";
            XmlNode section = doc.SelectSingleNode("/profile/section[@name='" + mainSection + "']");
            if (section == null) return;

            string bgPrefix = isReflex ? "myhome backdrops/" : "animations/basichome/";

            for (int i = 0; i < 25; i++)
            {
                string name = EntryValue(section, "menuItemName" + i, "");
                if (name.Length == 0) break;
                MenuEntry e = new MenuEntry();
                e.Name = name;
                e.Hyperlink = EntryInt(section, "menuItemHyperlink" + i, 0);
                e.RecentMedia = EntryValue(section, "menuItemRecentMedia" + i, "");
                string bg = EntryValue(section, "menuItemBgImage" + i, "");
                if (bg.Length > 0 && isReflex && (bg.Contains(".jpg") || bg.Contains(".png"))) e.Background = bgPrefix + bg;
                else if (bg.Length > 0 && !isReflex) e.Background = bgPrefix + bg;
                else e.Background = bg;
                string subSectionName = (isReflex ? "ReflexBasicHomeSubmenu" : "MayaBasicHomeSubmenu") + i;
                XmlNode sub = doc.SelectSingleNode("/profile/section[@name='" + subSectionName + "']");
                if (sub != null)
                {
                    for (int k = 0; k < 50; k++)
                    {
                        string subName = EntryValue(sub, "submenuItemName" + k, "");
                        if (subName.Length == 0) break;
                        MenuEntry c = new MenuEntry();
                        c.Name = subName;
                        c.Hyperlink = EntryInt(sub, "submenuItemHyperlink" + k, 0);
                        e.Children.Add(c);
                    }
                }
                entries.Add(e);
            }

            string prefixA = isMayaHd ? "#MayaHD." : "#maya.";
            string prefixB = isMayaHd ? "#maya." : "#MayaHD.";
            string[] prefixes = new string[] { prefixA, prefixB };
            foreach (string p in prefixes)
            {
                if (p.StartsWith("#MayaHD.") && !isMayaHd) continue;
                bool weather = EntryInt(section, "enWeather", 0) == 1;
                bool rss = EntryInt(section, "enRSS", 0) == 1;
                SetProp(p + "weather.visible", weather ? "yes" : "no");
                SetProp(p + "rss.visible", rss ? "yes" : "no");
                SetProp(p + "clock.clockBasicHome", EntryInt(section, "clockBasicHome", 0) == 1 ? "yes" : "no");
                SetProp(p + "clock.clockHome", EntryInt(section, "clockHome", 0) == 1 ? "yes" : "no");
                SetProp(p + "clock.clockElsewhere", EntryInt(section, "clockElsewhere", 0) == 1 ? "yes" : "no");
                SetProp(p + "backgroundImage", EntryInt(section, "EnableBackgroundImage", 0) == 1 ? "yes" : "no");
                SetProp(p + "bgImage.Plugins", EntryInt(section, "EnableBackgroundImagePlugins", 0) == 1 ? "yes" : "no");
            }
        }

        private void SetSubmenu()
        {
            for (int i = 1; i <= 6; i++) SetBlank("#subitem" + i);
            try { GUIControl.HideControl(BasicHomeWindow, 566); } catch { }
            if (entries.Count == 0) return;
            List<MenuEntry> children = entries[pointer].Children;
            for (int i = 0; i < children.Count && i < 6; i++) SetProp("#subitem" + (i + 1), children[i].Name);
            SetProp("#isarrowvisible", children.Count > 0 ? "yes" : "no");
            if (children.Count > 0) { try { GUIControl.ShowControl(BasicHomeWindow, 566); } catch { } }
        }

        private string Heading(int index)
        {
            if (entries.Count == 0) return "";
            int n = entries.Count;
            index = ((index % n) + n) % n;
            return entries[index].Name;
        }

        private void SetNeighbours()
        {
            if (entries.Count == 0) return;
            int n = entries.Count;
            SetProp("#topitem3", Heading(pointer - 3));
            SetProp("#topitem2", Heading(pointer - 2));
            SetProp("#topitem1", Heading(pointer - 1));
            SetProp("#homeitem", Heading(pointer));
            SetProp("#bottomitem1", Heading(pointer + 1));
            SetProp("#bottomitem2", Heading(pointer + 2));
            SetProp("#bottomitem3", Heading(pointer + 3));
            UpdateRecentMedia();
            try
            {
                string h = Heading(pointer);
                string t3 = Heading(pointer - 3), t2 = Heading(pointer - 2), t1 = Heading(pointer - 1);
                string b1 = Heading(pointer + 1), b2 = Heading(pointer + 2), b3 = Heading(pointer + 3);
                GUIControl.SetControlLabel(BasicHomeWindow, 801, h);
                GUIControl.SetControlLabel(BasicHomeWindow, 802, h);
                GUIControl.SetControlLabel(BasicHomeWindow, 901, h);
                GUIControl.SetControlLabel(BasicHomeWindow, 902, h);
            }
            catch { }
            UpdateOverlayLabels();
        }

        private void UpdateRecentMedia()
        {
            if (!isReflex || entries.Count == 0) return;
            string media = entries[pointer].RecentMedia ?? "";
            try
            {
                if (media == "Music") GUIControl.ShowControl(BasicHomeWindow, 117); else GUIControl.HideControl(BasicHomeWindow, 117);
                if (media == "Recordings") GUIControl.ShowControl(BasicHomeWindow, 118); else GUIControl.HideControl(BasicHomeWindow, 118);
                if (media == "MovingPictures") GUIControl.ShowControl(BasicHomeWindow, 119); else GUIControl.HideControl(BasicHomeWindow, 119);
                if (media == "TVSeries") GUIControl.ShowControl(BasicHomeWindow, 120); else GUIControl.HideControl(BasicHomeWindow, 120);
            }
            catch { }
        }

        private void UpdateOverlayLabels()
        {
            if (!isMayaHd) return;
            for (int i = 0; i < 5; i++)
            {
                try { GUIControl.SetControlLabel(BasicHomeWindow, 8501 + i, Heading(pointer + i - 2)); } catch { }
            }
        }

        private void UpdateBackground(int prev, int cur)
        {
            int idx = pointer;
            string current = entries.Count > 0 ? entries[((idx % entries.Count) + entries.Count) % entries.Count].Background : "";
            string previous = entries.Count > 0 ? entries[((prev % entries.Count) + entries.Count) % entries.Count].Background : "";
            if (imageToggle == 0)
            {
                SetProp("#visbgimage1", " ");
                SetProp("#visbgimage2", "yes");
                SetProp("#bgimage1", previous);
                SetProp("#bgimage2", current);
                imageToggle = 1;
            }
            else
            {
                SetProp("#visbgimage1", "yes");
                SetProp("#visbgimage2", " ");
                SetProp("#bgimage1", current);
                SetProp("#bgimage2", previous);
                imageToggle = 0;
            }
        }

        private void SelectCurrent()
        {
            if (entries.Count == 0) return;
            int target;
            if (submenuActive)
            {
                List<MenuEntry> ch = entries[pointer].Children;
                if (submenuIndex < 0 || submenuIndex >= ch.Count) return;
                target = ch[submenuIndex].Hyperlink;
            }
            else
            {
                target = entries[pointer].Hyperlink;
            }
            if (target > -1)
            {
                try
                {
                    GUIWindowManager.SendThreadMessage(new GUIMessage((GUIMessage.MessageType)59, 0, 0, 0, target, 0, null));
                }
                catch { }
                submenuActive = false;
            }
        }

        private void OnAction(MediaPortal.GUI.Library.Action action)
        {
            if (!started || edgesCountZero()) return;
            if (GUIWindowManager.ActiveWindow != BasicHomeWindow) return;
            int w = (int)action.wID;
            if (w == 4)
            {
                if (submenuActive) { submenuIndex++; if (submenuIndex >= entries[pointer].Children.Count) submenuIndex = 0; }
                else
                {
                    previousPointer = pointer;
                    pointer++; if (pointer >= entries.Count) pointer = 0;
                    SetNeighbours(); SetSubmenu(); UpdateBackground(previousPointer, pointer);
                }
            }
            else if (w == 3)
            {
                if (submenuActive) { submenuIndex--; if (submenuIndex < 0) submenuIndex = Math.Max(0, entries[pointer].Children.Count - 1); }
                else
                {
                    previousPointer = pointer;
                    pointer--; if (pointer < 0) pointer = entries.Count - 1;
                    SetNeighbours(); SetSubmenu(); UpdateBackground(previousPointer, pointer);
                }
            }
            else if (w == 7 || w == 2001)
            {
                SelectCurrent();
            }
            else if (w == 10 || w == 109 || w == 115)
            {
                submenuActive = false;
                SetProp("#subitem1", " ");
                SetNeighbours();
            }
            else if (w == 2 && submenuActive)
            {
                submenuActive = false;
            }
        }

        private bool edgesCountZero() { return entries.Count == 0; }

        public void Start()
        {
            started = false;
            entries.Clear();
            LoadConfig();
            if (entries.Count == 0) return;
            pointer = 0; previousPointer = 0; submenuActive = false; submenuIndex = 0; imageToggle = 0;
            SetNeighbours();
            SetSubmenu();
            SetProp("#visbgimage1", "yes");
            SetProp("#visbgimage2", "yes");
            SetProp("#bgimage1", entries[0].Background);
            SetProp("#bgimage2", entries[0].Background);
            if (isReflex)
            {
                SetProp("#firstload", "Yes");
                SetProp("#mainmenu", "901");
                SetProp("#menu_paused", "no");
            }
            GUIGraphicsContext.OnNewAction += OnAction;
            GUIPropertyManager.OnPropertyChanged += OnPropertyChanged;
            focusTimer = new Timer();
            focusTimer.Interval = 400;
            focusTimer.Tick += FocusTimerTick;
            focusTimer.Enabled = true;
            started = true;
        }

        private void OnPropertyChanged(string tag, string tagValue)
        {
            if (!started) return;
            if (tag == "#currentmoduleid" && tagValue != null && tagValue.IndexOf("35") >= 0)
            {
                SetNeighbours();
                SetSubmenu();
                try { GUIControl.FocusControl(BasicHomeWindow, 901); } catch { }
            }
            else if (tag == "#highlightedbutton" && tagValue != null && tagValue.StartsWith("#subitem"))
            {
                int n;
                if (int.TryParse(tagValue.Substring(8), out n))
                {
                    submenuActive = true;
                    submenuIndex = Math.Max(0, n - 1);
                }
            }
            else if (tag == "#homeitem")
            {
                submenuActive = false;
            }
        }

        private void FocusTimerTick(object sender, EventArgs e)
        {
            if (GUIWindowManager.ActiveWindow != BasicHomeWindow)
            {
                focusedOnce = false;
                return;
            }
            try
            {
                GUIWindow w = GUIWindowManager.GetWindow(BasicHomeWindow);
                if (w == null) return;
                GUIControl c = w.GetControl(901);
                if (c == null) return;
                if (!focusedOnce)
                {
                    if (isMayaHd) { GUIControl.FocusControl(BasicHomeWindow, 8501); focusedOnce = true; }
                    else if (!isReflex) { GUIControl.FocusControl(BasicHomeWindow, 901); focusedOnce = true; }
                    else focusedOnce = true;
                }
                SetNeighbours();
                GUIControl c302 = w.GetControl(302);
                GUIControl c102 = w.GetControl(102);
            }
            catch (Exception ex) { Log.Info("LegacyBasicHome: focus error " + ex.Message); }
        }

        public void Stop()
        {
            if (focusTimer != null) { focusTimer.Enabled = false; focusTimer.Dispose(); focusTimer = null; }
            if (started)
            {
                GUIGraphicsContext.OnNewAction -= OnAction;
                GUIPropertyManager.OnPropertyChanged -= OnPropertyChanged;
            }
            started = false;
        }

        public string PluginName() { return "Legacy BasicHome (Maya/MayaHD/Reflex)"; }
        public string Description() { return "Clean-room BasicHome menu plugin for Maya, MayaHD and Reflex configs on MediaPortal 1.39."; }
        public string Author() { return "gheitmann"; }
        public void ShowPlugin() { }
        public bool CanEnable() { return true; }
        public int GetWindowId() { return -1; }
        public bool DefaultEnabled() { return true; }
        public bool HasSetup() { return false; }
        public bool GetHome(out string strButtonText, out string strButtonImage, out string strButtonImageFocus, out string strPictureImage)
        {
            strButtonText = strButtonImage = strButtonImageFocus = strPictureImage = "";
            return false;
        }
    }
}
