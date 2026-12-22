using System;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Reflection;
using System.Windows.Forms;
using System.Globalization;
using Microsoft.Win32;
using System.Linq;
using System.Text;
using System.Collections.Generic;

class Setup {
 const string Name="VODKA Mod Updater", App="VODKA-Mod-Updater.exe", Tool="ShortcutTool.exe";
 const string Key=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Kelltomal.VodkaModUpdater";
 static string local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
 static string desktop=Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
 static string here=AppDomain.CurrentDomain.BaseDirectory;
 static string dir=Path.Combine(local,"Programs","Kelltomal","VODKA-Mod-Updater");
 static string state=Path.Combine(local,"Kelltomal","VODKA-Mod-Updater");
 static string[] files={App,"AutoUpdate.cmd","ReviewUpdates.cmd","Scan.cmd","ChooseFolder.cmd","CreateShortcut.cmd","README.md","README.ru.md",Tool};
 static bool ru=CultureInfo.CurrentUICulture.TwoLetterISOLanguageName=="ru";
 static bool portable;
 static string L(string a,string b){return ru?a:b;}
 static string Link {get{return Path.Combine(desktop,"VODKA.lnk");}}
 static string Backup {get{return Path.Combine(state,"Original-VODKA.lnk");}}
 static string Q(string s){return "\""+s+"\"";}
 static dynamic Shell(){return Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));}
 static bool Same(string a,string b){return String.Equals(a,b,StringComparison.OrdinalIgnoreCase);}
 static string Target(string link){
  if(!File.Exists(link))return "";
  return Shell().CreateShortcut(link).TargetPath;
 }
 static string Detect(){
  var candidates=new List<string>();
  string saved=Path.Combine(state,"folder.txt");
  if(File.Exists(saved))candidates.Add(File.ReadAllText(saved).Trim());
  foreach(string link in new[]{Link,Backup,Path.Combine(local,"VodkaModUpdater","VODKA-original.lnk"),Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory),"VODKA.lnk")}){
   try{string t=Target(link); if(Same(Path.GetFileName(t),"vodka-launcher.exe"))candidates.Add(Path.GetDirectoryName(t));}catch{}
  }
  candidates.Add(here); candidates.Add(Path.Combine(here,"VODKA"));
  foreach(string p in candidates)if(!String.IsNullOrEmpty(p)&&File.Exists(Path.Combine(p,"vodka-launcher.exe")))return p;
  return "";
 }
 static void MakeLink(string folder,string target,bool auto){
  Directory.CreateDirectory(state);
  string prev=Target(Link);
  if(File.Exists(Link)&&!Same(prev,target)&&!Same(prev,Path.Combine(dir,App))){
   if(!File.Exists(Backup))File.Copy(Link,Backup);
   else if(!File.ReadAllBytes(Backup).SequenceEqual(File.ReadAllBytes(Link)))
    {File.Copy(Backup,Path.Combine(state,"Original-"+Guid.NewGuid().ToString("N")+".lnk"));File.Copy(Link,Backup,true);}
  }
  string tmp=Path.Combine(desktop,"VODKA-"+Guid.NewGuid().ToString("N")+".lnk");
  try{
   dynamic l=Shell().CreateShortcut(tmp);
   l.TargetPath=target; l.Arguments=(auto?"--auto ":"")+Q(folder);
   l.WorkingDirectory=Path.GetDirectoryName(target);
   l.IconLocation=Path.Combine(folder,"vodka-launcher.exe")+",0";
   l.Description=auto?"VODKA + automatic mod updates":"VODKA + mod check";
   l.Save();
   if(!Same(Target(tmp),target))throw new IOException("Shortcut verification failed");
   if(File.Exists(Link))File.Replace(tmp,Link,null);else File.Move(tmp,Link);
  }finally{if(File.Exists(tmp))File.Delete(tmp);}
 }
 static void Install(string folder,bool auto){
  folder=Path.GetFullPath(folder.Trim().Trim('"')).TrimEnd('\\');
  if(!File.Exists(Path.Combine(folder,"vodka-launcher.exe")))throw new IOException(L("Выберите папку с vodka-launcher.exe.","Select the folder containing vodka-launcher.exe."));
  string target=Path.Combine(portable?here:dir,App);
  if(!portable){
   Directory.CreateDirectory(dir);
   if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)throw new IOException("Invalid destination");
   string staging=Path.Combine(dir,"stage-"+Guid.NewGuid().ToString("N"));
   Directory.CreateDirectory(staging);
   var done=new List<string>();
   try{
    foreach(string f in files){
     using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream(f))
     using(var output=File.Create(Path.Combine(staging,f)))input.CopyTo(output);
    }
    foreach(string f in files){
     string dest=Path.Combine(dir,f),src=Path.Combine(staging,f);
     if(File.Exists(dest))File.Replace(src,dest,src+".old");else File.Move(src,dest);
     done.Add(f);
    }
    Register();
    MakeLink(folder,target,auto);
   }catch{
    done.Reverse();
    foreach(string f in done){
     string dest=Path.Combine(dir,f),old=Path.Combine(staging,f+".old");
     if(File.Exists(old))File.Replace(old,dest,null);else File.Delete(dest);
    }
    if(!File.Exists(Path.Combine(dir,Tool)))Unregister();
    throw;
   }
   finally{
    foreach(string f in files)foreach(string suffix in new[]{"",".old"})File.Delete(Path.Combine(staging,f+suffix));
    Directory.Delete(staging);
   }
  }else{
   if(!File.Exists(target))throw new IOException("Extract the entire ZIP first.");
   MakeLink(folder,target,auto);
  }
  string ini=Path.Combine(state,"config.ini");
  if(!File.Exists(ini))File.WriteAllText(ini,"[interface]\r\nlanguage = en\r\n",new UTF8Encoding(false));
  File.WriteAllText(Path.Combine(state,"folder.txt"),folder,new UTF8Encoding(false));
 }
 static void Register(){
#if !TEST
  using(var k=Registry.CurrentUser.CreateSubKey(Key)){
   k.SetValue("DisplayName",Name); k.SetValue("Publisher","Kelltomal");
   k.SetValue("DisplayVersion",Version); k.SetValue("InstallLocation",dir);
   k.SetValue("UninstallString",Q(Path.Combine(dir,Tool))+" --uninstall");
   k.SetValue("DisplayIcon",Path.Combine(dir,App));
  }
#endif
 }
 static void Unregister(){
#if !TEST
  Registry.CurrentUser.DeleteSubKeyTree(Key,false);
#endif
 }
 static void Remove(){
  if(Same(Target(Link),Path.Combine(dir,App))){
   if(File.Exists(Backup))File.Copy(Backup,Link,true);else File.Delete(Link);
  }
  foreach(string f in files)File.Delete(Path.Combine(dir,f));
  Unregister();
  if(!Directory.EnumerateFileSystemEntries(dir).Any())Directory.Delete(dir);
 }
 static Form Window(){
  var w=new Form{Text=Name,ClientSize=new Size(572,410),StartPosition=FormStartPosition.CenterScreen,FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,BackColor=Color.FromArgb(19,16,29),ForeColor=Color.White,Font=new Font("Segoe UI",10),AutoScaleMode=AutoScaleMode.Dpi};
  var art=new PictureBox{Bounds=new Rectangle(0,0,572,120),SizeMode=PictureBoxSizeMode.StretchImage,Image=Image.FromStream(Assembly.GetExecutingAssembly().GetManifestResourceStream("miami.png"))};
  w.Controls.Add(art);
  art.Controls.Add(new Label{Text="VODKA",BackColor=Color.Transparent,AutoSize=true,Font=new Font("Segoe UI Black",29,FontStyle.Italic),Location=new Point(17,14)});
  art.Controls.Add(new Label{Text="MOD UPDATER   /   "+Version,BackColor=Color.Transparent,AutoSize=true,ForeColor=Color.FromArgb(255,161,203),Font=new Font("Segoe UI",10,FontStyle.Bold),Location=new Point(25,74)});
  w.Controls.Add(new Label{Text=L("Папка VODKA с файлом vodka-launcher.exe","VODKA folder containing vodka-launcher.exe"),AutoSize=true,Location=new Point(22,138)});
  var box=new TextBox{Text=Detect(),Bounds=new Rectangle(25,166,412,28),BackColor=Color.FromArgb(43,37,57),ForeColor=Color.White,BorderStyle=BorderStyle.FixedSingle};
  var browse=new Button{Text=L("Обзор…","Browse…"),Bounds=new Rectangle(445,162,102,32),FlatStyle=FlatStyle.Flat};
  browse.Click+=(s,e)=>{using(var d=new OpenFileDialog{Filter="VODKA|vodka-launcher.exe",FileName="vodka-launcher.exe",CheckFileExists=true})if(d.ShowDialog(w)==DialogResult.OK)box.Text=Path.GetDirectoryName(d.FileName);};
  var auto=new CheckBox{Checked=true,AutoSize=true,Location=new Point(25,211),Text=L("Обновлять проверенные моды перед запуском VODKA","Update verified mods before launching VODKA")};
  var note=new Label{Text=L("На рабочем столе появится ярлык VODKA. Сохраним копию прежнего ярлыка. Без галочки программа только проверит версии и откроет VODKA.","Creates a VODKA desktop shortcut and backs up the original. Clear the checkbox to check versions and launch VODKA without applying updates."),Bounds=new Rectangle(22,246,527,78),ForeColor=Color.FromArgb(205,198,222)};
  var go=new Button{Text=portable?L("Создать ярлык","Create shortcut"):L("Установить","Install"),Bounds=new Rectangle(345,343,202,42),FlatStyle=FlatStyle.Flat,Font=new Font("Segoe UI",11,FontStyle.Bold),BackColor=Color.FromArgb(255,139,188),ForeColor=Color.FromArgb(35,14,32)};
  go.FlatAppearance.BorderSize=0;
  var cancel=new Button{Text=L("Отмена","Cancel"),Bounds=new Rectangle(23,343,110,42),FlatStyle=FlatStyle.Flat,DialogResult=DialogResult.Cancel};
  go.Click+=(s,e)=>{try{
   if(!File.Exists(Path.Combine(box.Text.Trim().Trim('"'),"vodka-launcher.exe"))){browse.PerformClick();if(!File.Exists(Path.Combine(box.Text,"vodka-launcher.exe")))return;}
   go.Enabled=false;Install(box.Text,auto.Checked);
   MessageBox.Show(w,L("Готово. Запускайте VODKA через ярлык на рабочем столе.","Ready. Open VODKA from the new desktop shortcut."),Name);
   w.Close();
  }catch(Exception err){MessageBox.Show(w,err.Message,Name,MessageBoxButtons.OK,MessageBoxIcon.Error);go.Enabled=true;}};
  w.Controls.AddRange(new Control[]{box,browse,auto,note,go,cancel});w.ActiveControl=go;w.AcceptButton=go;w.CancelButton=cancel;
  return w;
 }
 const string Version="0.1.3";
 [STAThread] static int Main(string[] args){
  Application.EnableVisualStyles();
#if !TEST
  try{
   string ini=Path.Combine(state,"config.ini");
   if(File.Exists(ini)){
    bool section=false;
    ru=false;
    foreach(string line in File.ReadAllLines(ini)){
     string entry=line.Trim();
     if(entry.StartsWith("[")){section=entry=="[interface]";continue;}
     string[] pair=entry.Split(new[]{'='},2);
     if(section && pair.Length==2 && Same(pair[0].Trim(),"language"))ru=Same(pair[1].Trim(),"ru");
    }
   }
  }catch(IOException){}
#endif
  try{
#if TEST
   string test=Path.GetFullPath("test-profile");
   local=test;dir=Path.Combine(test,"Install");desktop=Path.Combine(test,"Desktop");state=Path.Combine(test,"State");
   Directory.CreateDirectory(desktop);
   string folder=Path.Combine(test,"Игры с пробелами","VODKA");
   Directory.CreateDirectory(folder);File.WriteAllText(Path.Combine(folder,"vodka-launcher.exe"),"fixture");
   dynamic link=Shell().CreateShortcut(Link);link.TargetPath=Path.Combine(folder,"vodka-launcher.exe");link.Save();
   var original=File.ReadAllBytes(Link);
   foreach(bool lang in new[]{true,false}){
    ru=lang;using(var w=Window()){w.StartPosition=FormStartPosition.Manual;w.Location=new Point(-10000,-10000);w.ShowInTaskbar=false;w.Show();w.Update();using(var b=new Bitmap(w.Width,w.Height)){w.DrawToBitmap(b,new Rectangle(0,0,w.Width,w.Height));b.Save(lang?"ru.png":"en.png");}}
   }
   if(!Same(Detect(),folder))throw new Exception("Detect");
      string testIni=Path.Combine(state,"config.ini");
   if(File.Exists(testIni))File.Delete(testIni);
   Install(folder,true);
   if(File.ReadAllLines(testIni).Length!=2||File.ReadAllLines(testIni)[1]!="language = en")throw new Exception("Invalid default INI");
   File.WriteAllText(testIni,"[interface]\r\nlanguage = ru\r\n");
   Install(folder,true);
   if(File.ReadAllLines(testIni)[1]!="language = ru")throw new Exception("Config reset");
   if(!Same(Target(Link),Path.Combine(dir,App))||Shell().CreateShortcut(Link).Arguments!="--auto "+Q(folder))throw new Exception("Install");
   if(!File.ReadAllBytes(Path.Combine(dir,App)).SequenceEqual(File.ReadAllBytes(Path.Combine("dist",App))))throw new Exception("Payload");
   Remove();
   if(!original.SequenceEqual(File.ReadAllBytes(Link)))throw new Exception("Restore");
   portable=true;here=Path.GetFullPath("dist");Install(folder,false);
   if(!Same(Target(Link),Path.Combine(here,App))||Shell().CreateShortcut(Link).Arguments!=Q(folder))throw new Exception("Portable");
   File.WriteAllText("test-ok.txt","PASS");
#else
   if(args.Length==1&&args[0]=="--uninstall"){
    if(MessageBox.Show(L("Удалить обновлятор и восстановить прежний ярлык? Моды и данные сохранятся.","Remove updater and restore the original shortcut? Mods and data will remain."),Name,MessageBoxButtons.YesNo)!=DialogResult.Yes)return 0;
    string tmp=Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString("N")+".exe");
    File.Copy(Application.ExecutablePath,tmp);
    Process.Start(tmp,"--remove "+Process.GetCurrentProcess().Id);
    return 0;
   }
   if(args.Length==2&&args[0]=="--remove"){
    try{Process.GetProcessById(int.Parse(args[1])).WaitForExit(8000);}catch(ArgumentException){}
    Remove();return 0;
   }
#if HELPER
   portable=true;
#endif
   Application.Run(Window());
#endif
   return 0;
  }catch(Exception e){
#if TEST
   File.WriteAllText("test-error.txt",e.ToString());
#else
   MessageBox.Show(e.Message,Name,MessageBoxButtons.OK,MessageBoxIcon.Error);
#endif
   return 1;
  }
 }
}





