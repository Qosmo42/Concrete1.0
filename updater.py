from pathlib import Path
import os,sys,io,zipfile,hashlib,json,re,time,shutil,subprocess,threading,queue,urllib.request as web,concurrent.futures as cf,ctypes,traceback
import configparser
from preview import Package, Preview, confirm
config_path=Path(os.environ['LOCALAPPDATA'])/'Kelltomal'/'VODKA-Mod-Updater'/'config.ini'
def read_language(path):
 cfg=configparser.ConfigParser(interpolation=None)
 try:
  path.parent.mkdir(parents=True,exist_ok=True)
  if not path.exists():
   with path.open('x',encoding='utf-8') as f:f.write('[interface]\nlanguage = en\n')
  with path.open(encoding='utf-8-sig') as f:cfg.read_file(f)
  value=cfg.get('interface','language',fallback='en').strip().lower()
  return value if value in ('en','ru') else 'en'
 except (OSError,UnicodeError,configparser.Error):return 'en'
language=read_language(config_path)
RU={'Select the VODKA folder containing vodka-launcher.exe': 'Выберите папку VODKA с файлом vodka-launcher.exe',
 'Missing vodka-launcher.exe': 'Файл vodka-launcher.exe не найден',
 'Recovery pending. Run in normal mode.': 'Запустите программу в обычном режиме для восстановления.',
 'VISE + 5 scripts': 'VISE и 5 скриптов',
 'Unknown version ': 'Неизвестная версия ',
 'Archive size': 'Слишком большой архив',
 'Path ': 'Путь ',
 'Layout ': 'Структура ',
 'Unsupported VISE build or ABI': 'Несовместимая сборка или ABI VISE',
 'Tour key mapping changed': 'Изменились клавиши тура',
 'Tracker key mapping changed': 'Изменились клавиши трекера',
 'Layout Real Garages': 'Структура Real Garages',
 'Layout Phone Kit': 'Структура Phone Kit',
 'Close the game and helper processes first': 'Сначала закройте игру и вспомогательные процессы',
 'Redirected path ': 'Перенаправление ',
 'Local package': 'Локальный пакет',
 'Protected file ': 'Защищённый файл ',
 'External change ': 'Внешнее изменение ',
 'New conflict ': 'Новый конфликт ',
 'Write error ': 'Ошибка записи ',
 'Download failed': 'Сбой загрузки',
 'Unexpected source': 'Неожиданный источник',
 'SHA-256 mismatch': 'Не совпадает SHA-256',
 'PortWatch: response': 'Ошибка ответа PortWatch',
 'No data for PortWatch': 'Нет данных PortWatch',
 'offline cache': 'офлайн, кэш',
 'Enter a public https://github.com/owner/repository URL.': 'Введите адрес публичного репозитория https://github.com/owner/repository.',
 'Invalid repository': 'Неверный адрес репозитория',
 'Disabled': 'Отключён',
 'Missing': 'Отсутствует',
 'Unreadable': 'Не читается',
 'Modified': 'Изменён',
 'Local development': 'Своя разработка',
 'Unknown version': 'Версия неизвестна',
 'Unverified': 'Не проверено',
 'Review': 'Проверить',
 'Verified': 'Проверено',
 'Archive checksum mismatch': 'Не совпадает контрольная сумма архива',
 'Exact release not found. Files left untouched.': 'Нужный релиз не найден. Файлы остались без изменений.',
 'Unexpected repository redirect': 'Перенаправление на другой репозиторий',
 'Unsupported release tag': 'Неподдерживаемый тег релиза',
 'No unique matching release asset. Use a same-name file or a single ZIP.': 'Нужен одноимённый файл или единственный ZIP в релизе.',
 'Release checksum mismatch': 'Не совпадает контрольная сумма релиза',
 'The ZIP must contain exactly one matching filename.': 'В архиве должен быть ровно один файл с этим именем.',
 'Empty asset': 'Пустой файл',
 'Recovery pending': 'Ожидается восстановление',
 'Files changed during review. Scan again.': 'Файлы изменились во время проверки. Повторите проверку.',
 'Backup mismatch': 'Резервная копия не совпадает с оригиналом',
 'Files changed. Scan again.': 'Файлы изменились. Повторите проверку.',
 'Write failed: ': 'Ошибка записи: ',
 ' | Backup ': ' | Копия ',
 'Restored: ': 'Восстановлено: ',
 'Switch this package to GitHub updates first.': 'Сначала включите для пакета обновления с GitHub.',
 'Selection changed or disabled. Scan again.': 'Выбранные файлы изменены или отключены. Повторите проверку.',
 'Exact files unavailable. Custom files cannot be restored from this release.': 'В этом релизе нет точных копий. Пользовательские файлы восстановить невозможно.',
 'Local': 'Локально',
 'Excluded: ': 'Исключён: ',
 'Expected SHA-256: ': 'Ожидаемый SHA-256: ',
 'Found: ': 'Фактически: ',
 'Unlinked': 'Нет привязки',
 'Possible match: https://github.com/': 'Возможное совпадение: https://github.com/',
 'Not detected': 'Не найден',
 'Downloaded ': 'Загружено ',
 'Available ': 'Доступно ',
 'Up to date': 'Актуально',
 'Check failed': 'Сбой проверки',
 'Updated to ': 'Обновлено до ',
 'VODKA • Mod files': 'VODKA • Файлы модов',
 'Mod files and update sources': 'Файлы модов и источники обновлений',
 'Choose a package or file. Local development keeps your changes out of updates.': 'Выберите пакет или файл. Свои разработки не обновляются автоматически.',
 'Excluded    ': 'Исключён    ',
 'No verified baseline for this version.': 'Для этой версии нет эталонных файлов.',
 'No file differences detected.': 'Расхождений нет.',
 'Repair selected': 'Восстановить',
 'Select missing or modified files to restore. Exclude intentional changes, or select an excluded file to include it again.': 'Выберите файлы для восстановления. Если вы изменили их сами, исключите их. Повторное нажатие вернёт их в проверку.',
 'File versions could not be verified. Compare with the official release or mark this package as local. No automatic repair.': 'Версия не подтверждена. Сравните файлы с релизом или отметьте пакет как свою разработку. Автовосстановление недоступно.',
 'No repository linked': 'Репозиторий не указан',
 'Different release available: ': 'Релиз отличается: ',
 'Check release': 'Проверить релиз',
 'Use a public GitHub release with the same filename or a single ZIP. You approve each replacement.': 'Нужен публичный релиз GitHub с одноимённым файлом или одним ZIP. Каждую замену вы подтверждаете вручную.',
 'Update available': 'Есть обновление',
 'No mod files found.': 'Файлы модов не найдены.',
 'GitHub updates': 'С GitHub',
 '?\nChanged files will still require review.': '?\nИзменённые файлы всё равно потребуют проверки.',
 'Resume checks from github.com/': 'Возобновить проверку github.com/',
 'Public repository URL for ': 'Адрес публичного репозитория для ',
 'Saved. Click Check release to compare now. Future checks run at startup.': 'Сохранено. Нажмите «Проверить релиз» для сравнения. Дальше проверка будет выполняться при запуске.',
 'Select one or more files first.': 'Сначала выберите файлы.',
 'Select one or more missing or modified files first.': 'Выберите отсутствующие или изменённые файлы.',
 'Only missing or modified files can be restored.': 'Можно восстановить только отсутствующие или изменённые файлы.',
 '. Modified files will be backed up.': '. Перед заменой сохраним копии.',
 '\n\nFiles selected: ': '\n\nВыбрано файлов: ',
 'Restore from ': 'Восстановить из ',
 'Confirm repair': 'Подтвердите восстановление',
 'Matches ': 'Совпадает с ',
 'Confirm replacement': 'Подтвердите замену',
 ')?\n\nThis will run third-party code on the next game launch. Your file will be backed up.\n\nSHA-256: ': ')?\n\nПри следующем запуске игры будет выполнен сторонний код. Перед заменой сохраним копию.\n\nSHA-256: ',
 ' from github.com/': ' из github.com/',
 'Replace ': 'Заменить ',
 'Source changed.': 'Источник изменился.',
 'Done. Backup: ': 'Готово. Резервная копия: ',
 'Files unchanged or recovery required': 'Файлы без изменений или требуется восстановление',
 'Checking release files…': 'Проверяю файлы релиза…',
 'Review files': 'Проверка файлов',
 'Exclude / include': 'Исключить / вернуть',
 'Done': 'Готово',
 'Open file report': 'Открыть отчёт по файлам',
 'Recovery required': 'Требуется восстановление',
 'VODKA   /   Mod updates': 'VODKA   /   Обновление модов',
 'M O D S   /   G T A   V I': 'М О Д Ы   /   G T A   V I',
 'Checking for updates': 'Проверка обновлений',
 'Mod': 'Мод',
 'Source': 'Источник',
 'Version': 'Версия',
 'Status': 'Статус',
 'Checking…': 'Проверяю…',
 'Check only': 'Только проверка',
 'VODKA will start automatically': 'VODKA запустится автоматически',
 'Update history': 'Журнал обновлений',
 'Mod files': 'Файлы модов',
 'Close': 'Закрыть',
 'Launch VODKA': 'Запустить VODKA',
 ' differences': ' расхождений',
 'Review mod files': 'Проверьте файлы модов',
 'Mod files reviewed': 'Файлы модов проверены',
 'Mismatch': 'Несовпадение',
 'Update check complete': 'Проверка завершена',
 'Updated packages: ': 'Обновлено модов: ',
 'Some checks failed': 'Есть ошибки проверки',
 'See update history': 'Подробности в журнале',
 'Launching VODKA…': 'Запускаю VODKA…',
 'Check only • Game not launched': 'Проверка без запуска игры',
 'Downloaded': 'Загружено',
 'Skipped': 'Пропущено',
 'Updated': 'Обновлено',
 'Check': 'Проверка',
 'online': 'онлайн',
 'cache': 'кэш',
 'unavailable': 'недоступен',
 'missing': 'отсутствует',
 'unreadable': 'не читается',
 'local': 'своя разработка',
 'disabled': 'отключён'}
RU.update({'Package conflict: ':'Конфликт пакетов: ', 'Skipped':'Пропущено',
 'Update cancelled':'Обновление отменено', 'Source changed.':'Источник изменился.'})
def tr(s):
 return RU.get(s,s) if language=='ru' else s

assets=Path(__file__).resolve().parent
base=Path(os.environ['LOCALAPPDATA'])/'Kelltomal'/'VODKA-Mod-Updater'
base.mkdir(parents=True,exist_ok=True)
home=base
game=None
state=None
scan='--scan' in sys.argv
auto='--auto' in sys.argv and not scan
def setup():
 global game,state,home
 import tkinter as tk
 from tkinter import filedialog,messagebox
 settings=base/'folder.txt'
 root=tk.Tk()
 root.withdraw()
 folder=next((a for a in sys.argv[1:] if not a.startswith('--')),None)
 if not folder and settings.exists() and '--choose' not in sys.argv:
  folder=settings.read_text(encoding='utf8')
 if not folder or not (Path(folder)/'vodka-launcher.exe').is_file():
  folder=filedialog.askdirectory(title=tr('Select the VODKA folder containing vodka-launcher.exe'))
  if not folder:
   root.destroy()
   return False
  if not (Path(folder)/'vodka-launcher.exe').is_file():
   messagebox.showerror('VODKA',tr('Missing vodka-launcher.exe'))
   root.destroy()
   return False
 root.destroy()
 game=Path(folder).resolve()
 if not scan:put(settings,str(game).encode())
 home=base/sha(str(game).casefold().encode())[:20]
 home.mkdir(exist_ok=True)
 state=home/'installed.json'
 if (home/'pending').exists():
  require(not scan,tr('Recovery pending. Run in normal mode.'))
  recover()
 db=json.loads(state.read_text()) if state.exists() else {}
 baseline=json.loads((assets/'baseline.json').read_text())
 for k,entry in baseline.items():
  if k not in db and all(f in prefs() or fingerprint(f)==h for f,h in entry['hash'].items()) and any(f not in prefs() and fingerprint(f)==h for f,h in entry['hash'].items()):
   db[k]=entry
 put(state,json.dumps(db,indent=2).encode())
 return True
scripts='dynamic_weather_cycle speed_trap auto_pitstop_hud photo_mode_director leonida_tour'.split()
# Local cache identifier, upstream repository, asset pattern, display name
mods={
'vise':('letilav0/VISE','VISE-Runner-Bundle-{}-windows-x64',tr('VISE + 5 scripts')),
'garage':('korpsicle/real-garages-vi','real-garages-vi-{}','Real Garages VI'),
'triggers':('kGierek/enhanced-triggers','EnhancedTriggers-{}','Enhanced Triggers'),
'hud':('bwcon/vice-hud-meters','HudMeters-{}','HUD Meters'),
'phone':('dazacode/phone-kit','dazacode.phone-kit-{}','Phone Kit'),
'quit':('0xAuro/NativeQuit','NativeQuit-v{}','NativeQuit'),
'keys':('FiveNine/truekeys','truekeys-{}-windows','TrueKeys'),
'ach':('Sumo1433/SumoNoir-Achievements','SumoNoir-Achievements-{}','Achievements'),
'dispatch':('HUKZSH/Dispatch-Life','DispatchLife-{}','Dispatch Life'),
'audio':('Gooreek/VI-DualSense-Audio','VI-DualSenseAudio-v{}','DualSense Audio')}
sha=lambda b:hashlib.sha256(b).hexdigest()
def require(cond,msg):
 if not cond:raise ValueError(msg)
def version(s):
 require(re.fullmatch(r'\d+\.\d+\.\d+',s),tr('Unknown version ')+s)
 return tuple(map(int,s.split('.')))
def package(k,v,raw):
 z=zipfile.ZipFile(io.BytesIO(raw))
 require(sum(x.file_size for x in z.infolist())<350000000,tr('Archive size'))
 files={}
 def add(dst,src):
  require(all(re.fullmatch(r'[\w .+@-]+',p) and p.rstrip('. ')==p for p in dst.split('/')),tr('Path ')+dst)
  require(dst not in files and z.namelist().count(src)==1,tr('Layout ')+src)
  files[dst]=z.read(src)
 if k=='vise':
  base='VISE-Runner-Bundle-'+v+'-windows-x64/'
  for f in ['vise-bundle.json','xinput1_4.dll','ViceHook.dll','vise_core.dll','profiles/1.0.2.1.json','profiles/natives.1.0.2.1.json']+['plugins/vise-'+x+'.asi' for x in ('luau','menu','mnk','textures','vfs')]:add(f,base+f)
  meta=json.loads(files['vise-bundle.json'])
  require(meta['version']==v and meta['target_build']=='1.0.2.1' and meta['abi']=='1.1',tr('Unsupported VISE build or ABI'))
  for src in z.namelist():
   f=src.removeprefix(base)
   if f.startswith(('scripts/lib/','scripts/examples/')) and f.endswith(('.luau','.png')):add(f,src)
  for n in scripts:
   f='scripts/'+n+'.luau'
   data=files['scripts/examples/'+n+'.luau'].decode()
   if n=='leonida_tour':
    a='vise.input.just_pressed("APOSTROPHE")'
    require(data.count(a)==1,tr('Tour key mapping changed'))
    data=data.replace(a,'vise.input.is_down("ALT") and vise.input.just_pressed("Y")').replace("' (APOSTROPHE)",'Alt+Y').replace("' Warp","Alt+Y Warp").replace("Warp Current (')","Warp Current (Alt+Y)")
   if n=='speed_trap':
    a='vise.input.just_pressed("F10")'
    require(data.count(a)==1,tr('Tracker key mapping changed'))
    data=data.replace(a,'vise.input.is_down("ALT") and vise.input.just_pressed("D")').replace('F10','Alt+D')
   files[f]=data.encode()
 elif k=='garage':
  for f in z.namelist():
   if re.fullmatch(r'scripts/(lib/)?real_garages\w*\.luau|scripts/phone_kit/apps/sunshine/[\w.-]+\.(json|png|html|css|js)',f):add(f,f)
  require('scripts/real_garages.luau' in files and 'scripts/phone_kit/apps/sunshine/app.json' in files,tr('Layout Real Garages'))
 elif k=='phone':
  for src in z.namelist():
   f=src.removeprefix('dazacode.phone-kit/')
   if f in ('plugins/phone-kit.asi','plugins/PhoneKit/phone-kit-host.exe','scripts/phone_kit_runtime.luau') or (f.startswith('scripts/phone_kit/sdk/') and f.endswith(('.css','.js'))):add(f,src)
  require(len(files)>=7 and 'plugins/phone-kit.asi' in files,tr('Layout Phone Kit'))
 elif k=='dispatch':add('hid.dll','hid.dll')
 elif k=='keys':
  for ext,d in [('exe','plugins'),('dll','mods')]:add(d+'/truekeys.'+ext,'truekeys-'+v+'/truekeys.'+ext)
 elif k in ('triggers','hud','quit'):
  f={'triggers':'EnhancedTriggers.asi','hud':'HudMeters.asi','quit':'NativeQuit.asi'}[k]
  add('plugins/'+f,f)
 else:
  for f in (['mods/Achievements.dll'] if k=='ach' else ['mods/VI-DualSenseAudio.dll','plugins/VI-DualSenseOverlay.asi']):add(f,f)
 return files
def closed():
 procs=subprocess.check_output(['tasklist.exe','/FO','CSV','/NH'],creationflags=subprocess.CREATE_NO_WINDOW).lower()
 require(not any(b'"'+p+b'.exe"' in procs for p in (b'vodka',b'game_scarlett_master',b'phone-kit-host',b'truekeys')),tr('Close the game and helper processes first'))
def dest(f):
 p=game/f
 require(p.resolve().is_relative_to(game.resolve()) and not p.is_symlink(),tr('Redirected path ')+f)
 return p
def put(p,data):
 p.parent.mkdir(parents=True,exist_ok=True)
 t=p.with_name(p.name+'.update-'+str(os.getpid()))
 try:
  with t.open('xb') as out:out.write(data)
  os.replace(t,p)
 finally:t.unlink(missing_ok=True)
def recover():
 marker=home/'pending'
 if not marker.exists():return
 closed()
 b=home/'backups'/marker.read_text()
 for f in json.loads((b/'files.json').read_text()):
  p=dest(f)
  if (b/f).exists():put(p,(b/f).read_bytes())
  else:p.unlink(missing_ok=True)
 if (b/'installed.json').exists():put(state,(b/'installed.json').read_bytes())
 else:state.unlink(missing_ok=True)
 if (b/'previous-sources.json').exists():
  put(home/'sources.json',(b/'previous-sources.json').read_bytes())
 elif (b/'no-sources').exists():
  (home/'sources.json').unlink(missing_ok=True)
 marker.unlink()
def request_preview(plan):
 answer=queue.Queue()
 events.put(('preview',(plan,answer)))
 return answer.get()

def check_owners(db,key,files):
 owners={Path(f):k for k,entry in db.items() if k!=key for f in entry['hash']}
 for f in files:
  require(Path(f) not in owners,tr('Package conflict: ')+f)

def apply(batch,approve=request_preview):
 closed()
 before=state.read_bytes()
 db=json.loads(before)
 protected=prefs()
 changes={};original={};entries={};kept=set()
 reserved=set()
 for k,(v,pkg) in batch.items():
  require(k in db and k not in protected,tr('Local package'))
  hashes=db[k]['hash']
  check_owners(db,k,pkg.files)
  for f in pkg.files:
   require(Path(f) not in reserved,tr('Package conflict: ')+f)
   reserved.add(Path(f))
   require(f not in protected or f in hashes,tr('Protected file ')+f)
  old={f:fingerprint(f) for f in hashes.keys() | pkg.files.keys() if f not in protected}
  for f,h in old.items():
   require(h==hashes.get(f,'missing'),(tr('External change ') if f in hashes else tr('New conflict '))+f)
   if h=='missing':require(status(f,'')==tr('Missing'),tr('New conflict ')+f)
  delta={f:data for f,data in pkg.files.items() if f in old and old[f]!=sha(data)}
  plan=Preview(pkg,old,delta,mods[k][2] if k in mods else k,db[k]["version"])
  if delta and (plan.shared or '--review' in sys.argv) and not approve(plan):
   events.put((k,tr('Skipped')))
   continue
  kept.update(plan.keep)
  changes.update(plan.writes)
  original.update(old)
  if not plan.writes and (plan.keep or all(f in protected for f in pkg.files)):
   events.put((k,tr('Skipped')))
   continue
  entries[k]={'version':v,'hash':{f:sha(d) for f,d in pkg.files.items()}}
 if entries or kept:
  require(state.read_bytes()==before and prefs()==protected,tr('Source changed.'))
  replace_files(changes,original,entries,kept)
 return entries

def fetch(url,limit,timeout):
 with web.urlopen(web.Request(url,headers={'User-Agent':'VODKA-ModUpdater/1.0'}),timeout=timeout) as r:
  data=r.read(limit+1)
  require(len(data)<=limit and r.url.startswith('https://'),tr('Download failed'))
  return data
def release(k,current):
 repo,pattern,name=mods[k]
 base='https://github.com/'+repo+'/releases/'
 with web.urlopen(base+'latest',timeout=7) as r:
  require(r.url.startswith(base+'tag/'),tr('Unexpected source'))
  tag=r.url.split('/')[-1]
 if k!='audio' or tag!='Release':
  v=tag.removeprefix('v')
  if version(v)<=version(current):return current,None
 html=fetch(base+'expanded_assets/'+tag,4000000,8).decode()
 if k=='audio' and tag=='Release':
  v=re.search(r'/VI-DualSenseAudio-v(\d+\.\d+\.\d+)\.zip"',html)[1]
  if version(v)<=version(current):return current,None
 name=pattern.format(v)+'.zip'
 path='download/'+tag+'/'+name
 block=html.split('/'+repo+'/releases/'+path+'"',1)[1].split('</li>',1)[0]
 digest=re.search(r'sha256:([a-f0-9]{64})',block)[1]
 data=fetch(base+path,140000000,35)
 require(sha(data)==digest,tr('SHA-256 mismatch'))
 return v,Package(repo,tag,name,digest,package(k,v,data))
def log(s):
 with (home/'history.log').open('a',encoding='utf8') as f:f.write(time.strftime('%Y-%m-%d %H:%M:%S ')+s+'\n')
events=queue.Queue()
# PortWatch is metadata only. It cannot change package destinations or update sources.
def pw_index(raw):
 items=json.loads(raw)['mods']
 require(isinstance(items,list) and 0<len(items)<50000,tr('PortWatch: response'))
 repos={}
 names={}
 for m in items:
  if m.get('hidden') or m.get('forge','github')!='github':continue
  repo=m.get('repo','')
  if not re.fullmatch(r'[\w.-]+/[\w.-]+',repo,re.ASCII):continue
  key=repo.casefold()
  repos[key]=repo
  for label in [m.get('name',''),m.get('id',''),repo.split('/')[-1]]:
   token=re.sub('[^a-z0-9]','',label.casefold())
   if len(token)>=6:names.setdefault(token,set()).add(key)
 require(bool(repos),tr('No data for PortWatch'))
 return repos,names
def pw_data():
 path=home/'portwatch.json'
 cache=None
 try:
  cache=pw_index(path.read_bytes())
  if 0<=time.time()-path.stat().st_mtime<21600:return *cache,tr('cache')
 except Exception:pass
 try:
  data=fetch('https://portwatch-vi.xyz/data/mods.json',12000000,4)
  result=pw_index(data)
  put(path,data)
  return *result,tr('online')
 except Exception as e:
  log('PortWatch: '+repr(e))
  if cache:return *cache,tr('offline cache')
  return {},{},tr('unavailable')
def prefs():
 p=home/'sources.json'
 return json.loads(p.read_text(encoding='utf-8-sig')) if p.exists() else {}
def save_pref(key,value):
 db=prefs()
 if value:db[key]=value
 else:db.pop(key,None)
 put(home/'sources.json',json.dumps(db,indent=2).encode())
def repo_name(url):
 m=re.fullmatch(r'(?:https://github\.com/)?([A-Za-z0-9][\w-]{0,38}/[A-Za-z0-9_.-]{1,100})/?',url.strip(),re.ASCII|re.I)
 require(m and m[1].split('/')[1] not in ('.','..'),tr('Enter a public https://github.com/owner/repository URL.'))
 result=m[1].removesuffix('.git')
 require(result.split('/')[1] not in ('','.','..'),tr('Invalid repository'))
 return result
def fingerprint(f):
 try:
  p=dest(f)
  if not p.exists():return 'missing'
  if not p.is_file():return 'unreadable'
  return sha(p.read_bytes())
 except (OSError,ValueError):return 'unreadable'
def status(f,h):
 now=fingerprint(f)
 if now==h:return ''
 if now=='missing':
  if any((game/(f+x)).exists() for x in ('.off','.disabled')):return tr('Disabled')
  return tr('Missing')
 return tr('Unreadable') if now=='unreadable' else tr('Modified')
def is_local(key):
 return prefs().get(key,{}).get('mode') in ('local','disabled')
def scan_items():
 db=json.loads(state.read_text())
 cfg=prefs()
 baseline=json.loads((assets/'baseline.json').read_text())
 result={}
 for k in mods:
  entry=db.get(k,baseline[k])
  hashes=entry['hash']
  if k not in db and not any((game/f).is_file() for f in hashes if f.endswith(('.dll','.asi','real_garages.luau'))):continue
  if k not in db and not any(fingerprint(f)==h for f,h in hashes.items() if f.endswith(('.dll','.asi','real_garages.luau'))):
   if k=='dispatch' or not any((game/f).is_file() for f in hashes if f.endswith(('.asi','real_garages.luau','vise_core.dll','truekeys.dll','Achievements.dll'))):continue
   result[k]=(tr('Local development') if k in cfg else tr('Unknown version'),{f:tr('Unverified') for f in hashes if (game/f).exists()},entry)
   continue
  bad={f:err for f,h in hashes.items() if f not in cfg and (err:=status(f,h))}
  result[k]=(tr('Local development') if k in cfg else (tr('Review') if bad else tr('Verified')),bad,entry)
 return result
def extras():
 known={f.casefold() for _,_,entry in scan_items().values() for f in entry['hash']}
 paths=set()
 for folder in ('','mods','plugins','scripts'):
  basepath=game/folder
  if not basepath.is_dir() or not basepath.resolve().is_relative_to(game.resolve()):continue
  for p in basepath.iterdir():
   if p.is_symlink() or p.is_junction():continue
   if p.is_dir() and folder and not p.name.startswith('.') and p.name.casefold() not in ('examples','lib','phone_kit','stream','textures','locales','phonekit','truekeys-0.6.2','truekeys-data'):
    children=p.iterdir()
   else:children=[p]
   for item in children:
    if not item.is_file() or item.is_symlink() or item.suffix.lower() not in ('.asi','.luau','.lua','.dll','.js'):continue
    f=item.relative_to(game).as_posix()
    if f.casefold() in known or f.casefold() in ('sdl3.dll','mods/real_garages.luau'):continue
    paths.add(f)
 return sorted(paths|{f for f in prefs() if f not in mods and f.casefold() not in known})
def fixed_package(k,v):
 repo,pattern,_=mods[k]
 version(v)
 name=pattern.format(v)+'.zip'
 for tag in (['Release'] if k=='audio' else ['v'+v,v]):
  try:
   root='https://github.com/'+repo+'/releases/'
   html=fetch(root+'expanded_assets/'+tag,4000000,10).decode()
   path='download/'+tag+'/'+name
   block=html.split('/'+repo+'/releases/'+path+'"',1)[1].split('</li>',1)[0]
   digest=re.search(r'sha256:([a-f0-9]{64})',block)[1]
   raw=fetch(root+path,140000000,40)
   require(sha(raw)==digest,tr('Archive checksum mismatch'))
   return Package(repo,tag,name,digest,package(k,v,raw))
  except (IndexError,web.HTTPError):continue
 raise ValueError(tr('Exact release not found. Files left untouched.'))
def linked_asset(f,repo):
 repo=repo_name(repo)
 url='https://github.com/'+repo+'/releases/'
 with web.urlopen(url+'latest',timeout=9) as r:
  require(r.url.lower().startswith(url.lower()+'tag/'),tr('Unexpected repository redirect'))
  tag=r.url.split('/')[-1]
 require(re.fullmatch(r'[\w.+-]+',tag,re.ASCII),tr('Unsupported release tag'))
 page=fetch(url+'expanded_assets/'+tag,4000000,10).decode()
 prefix='/'+repo+'/releases/download/'+tag+'/'
 items=re.findall(re.escape(prefix)+r'([\w.+-]+)"[^<]*.*?sha256:([0-9a-f]{64})',page,re.I|re.S)
 exact=[a for a in items if a[0].casefold()==Path(f).name.casefold()]
 choices=exact or [a for a in items if a[0].lower().endswith('.zip') and not any(x in a[0].lower() for x in ('source','symbols','debug'))]
 require(len(choices)==1,tr('No unique matching release asset. Use a same-name file or a single ZIP.'))
 name,digest=choices[0]
 raw=fetch(url+'download/'+tag+'/'+name,80000000,35)
 require(sha(raw)==digest,tr('Release checksum mismatch'))
 if not exact:
  with zipfile.ZipFile(io.BytesIO(raw)) as z:
   hits=[m for m in z.infolist() if Path(m.filename).name.casefold()==Path(f).name.casefold() and not m.is_dir()]
   require(len(hits)==1 and hits[0].file_size<=50000000,tr('The ZIP must contain exactly one matching filename.'))
   raw=z.read(hits[0])
 require(raw,tr('Empty asset'))
 return Package(repo,tag,name,digest,{f:raw})
def replace_files(changes,original,entries=None,kept=()):
 closed()
 require(not (home/'pending').exists(),tr('Recovery pending'))
 require(all(f.lower().endswith('.dll') and f not in changes and original.get(f) not in (None,'missing','unreadable') for f in kept),tr('Source changed.'))
 require((changes or entries or kept) and all(fingerprint(f)==original[f] and original[f]!='unreadable' for f in original),tr('Files changed during review. Scan again.'))
 b=home/'backups'/(time.strftime('%Y%m%d-%H%M%S')+'-'+os.urandom(4).hex())
 b.mkdir(parents=True)
 for f in changes:
  if dest(f).exists():
   (b/f).parent.mkdir(parents=True,exist_ok=True)
   shutil.copy2(dest(f),b/f)
   require(sha((b/f).read_bytes())==original[f],tr('Backup mismatch'))
 shutil.copy2(state,b)
 if kept:
  sources=home/'sources.json'
  if sources.exists():shutil.copy2(sources,b/'previous-sources.json')
  else:(b/'no-sources').touch()
 (b/'files.json').write_text(json.dumps(list(changes)))
 closed()
 require(all(fingerprint(f)==original[f] for f in original),tr('Files changed. Scan again.'))
 marker=home/'pending'
 put(marker,b.name.encode())
 try:
  for f,data in changes.items():
   put(dest(f),data)
   require(fingerprint(f)==sha(data),tr('Write failed: ')+f)
  if kept:
   config=prefs()
   for f in kept:config[f]={'mode':'local'}
   put(sources,json.dumps(config,indent=2).encode())
  if entries:
   db=json.loads(state.read_text())
   db.update(entries)
   put(state,json.dumps(db,indent=2).encode())
  marker.unlink()
 except BaseException:
  recover()
  raise
 log(('Записано: ' if language=='ru' else 'Written: ')+', '.join(changes)+tr(' | Backup ')+b.name)
 return b
def prepare_repair(k,selected,original):
 require(not is_local(k),tr('Switch this package to GitHub updates first.'))
 kind,bad,entry=scan_items()[k]
 require(kind==tr('Review') and selected and all(bad.get(f) in (tr('Modified'),tr('Missing')) for f in selected),tr('Selection changed or disabled. Scan again.'))
 closed()
 pkg=fixed_package(k,entry['version'])
 files=pkg.files
 require(all(f in files and sha(files[f])==entry['hash'][f] for f in selected),tr('Exact files unavailable. Custom files cannot be restored from this release.'))
 return Preview(pkg,original,{f:files[f] for f in selected},mods[k][2]),entry
def detect():
 repos,names,mode=pw_data()
 current=scan_items()
 cfg=prefs()
 lines=[time.strftime('%Y-%m-%d %H:%M')+'    PortWatch — '+mode,'']
 matches={}
 count=0
 for k,(kind,bad,entry) in current.items():
  repo=mods[k][0]
  source='PortWatch' if repo.lower() in repos else 'GitHub'
  if kind==tr('Local development'):source=tr('Local')
  elif kind==tr('Unknown version'):source=tr('Unverified')
  elif kind==tr('Verified'):count+=1
  matches[k]=source
  lines.extend([mods[k][2]+' — '+kind,'https://github.com/'+repo])
  for f,want in entry['hash'].items():
   if f in cfg:lines.append(tr('Excluded: ')+f)
   elif f in bad:lines.extend([bad[f]+': '+f,tr('Expected SHA-256: ')+want,tr('Found: ')+tr(fingerprint(f))])
  lines.append('')
 others=extras()
 for f in others:
  pref=cfg.get(f,{})
  if pref:lines.append(f+' — '+pref.get('repo',tr(pref['mode'])));continue
  token=re.sub('[^a-z0-9]','',Path(f).stem.casefold())
  candidates=names.get(token,set())
  try:
   with dest(f).open('rb') as stream:buf=stream.read(1048576)
   links={r.decode('ascii').lower().removesuffix('.git') for r in re.findall(rb'https://github\.com/([\w.-]+/[\w.-]+)',buf,re.I)}&set(repos)
   if len(links)==1 and (not candidates or links&candidates):candidates=links
  except Exception:pass
  lines.append(f+' — '+(tr('Possible match: https://github.com/')+repos[next(iter(candidates))] if len(candidates)==1 else tr('Unlinked')))
 put(home/'detected.txt',('\n'.join(lines)+'\n').encode('utf-8-sig'))
 log(f'Проверено: {count} | PortWatch: {mode} | Других файлов: {len(others)}' if language=='ru' else f'Verified: {count} | PortWatch: {mode} | Additional files: {len(others)}')
 events.put(('detect',(matches,count,len(others))))
def safe_detect():
 try:detect()
 except Exception:log(traceback.format_exc())
linked={}
def linked_check(f,cfg):
 try:
  if fingerprint(f)=='unreadable':return
  pkg=linked_asset(f,cfg['repo'])
  if sha(pkg.files[f])!=fingerprint(f):linked[f]=pkg.tag
 except Exception as e:log(f+' — '+str(e))
def check():
 try:
  recover()
  db=json.loads(state.read_text())
  batch={}
  current=scan_items()
  with cf.ThreadPoolExecutor(11) as pool:
   pool.submit(safe_detect)
   for f,cfg in prefs().items():
    if f not in mods and cfg['mode']=='github':pool.submit(linked_check,f,cfg)
   jobs={}
   for k in mods:
    if k not in current:events.put((k,tr('Not detected')));continue
    kind,bad,entry=current[k]
    if kind!=tr('Verified') or k not in db:
     events.put((k,kind));continue
    jobs[pool.submit(release,k,entry['version'])]=k
   for job in cf.as_completed(jobs):
    k=jobs[job]
    try:
     v,files=job.result()
     if files:
      batch[k]=(v,files)
      events.put((k,(tr('Downloaded ') if auto else tr('Available '))+v))
     else:events.put((k,tr('Up to date')))
     log(k+' '+v)
    except Exception as e:
     log(k+' '+repr(e))
     events.put((k,tr('Check failed')))
  if batch and auto:
   installed=apply(batch)
   safe_detect()
   for k in installed:events.put((k,tr('Updated to ')+batch[k][0]))
 except Exception as e:
  log(traceback.format_exc())
  events.put(('error',str(e)))
 finally:events.put(('end',None))


def manage(root,refresh):
 import tkinter as tk
 from tkinter import messagebox,simpledialog
 w=tk.Toplevel(root)
 w.title(tr('VODKA • Mod files'))
 bg='#14111e';fg='#fff6fd';pink='#ff91bf';pale='#cbc3db'
 w.configure(bg=bg,padx=18,pady=14)
 w.transient(root)
 w.grab_set()
 w.resizable(True,True)
 def label(txt,size=10,color=fg):
  x=tk.Label(w,text=txt,bg=bg,fg=color,font=('Segoe UI',size),justify='left',anchor='w')
  x.pack(fill='x',pady=3)
  return x
 label(tr('Mod files and update sources'),15)
 label(tr('Choose a package or file. Local development keeps your changes out of updates.'),10,pale)
 def listing(height):
  row=tk.Frame(w,bg=bg)
  row.pack(fill='both',expand=True,pady=5)
  bar=tk.Scrollbar(row)
  box=tk.Listbox(row,width=78,height=height,bg='#211c30',fg=fg,font=('Segoe UI',10),highlightthickness=0,bd=0,selectbackground='#754261',selectforeground='white',activestyle='none',exportselection=False,yscrollcommand=bar.set)
  bar.configure(command=box.yview)
  bar.pack(side='right',fill='y');box.pack(fill='both',expand=True)
  return box
 items=listing(6)
 info=label('',10,pink)
 info.configure(wraplength=615)
 detail=listing(5)
 detail.configure(selectmode='extended')
 tip=label('',10,pale);tip.configure(wraplength=610)
 actions=tk.Frame(w,bg=bg);actions.pack(fill='x',pady=8)
 keys=[];paths=[];current={};cfg={}
 def key():return keys[items.curselection()[0]] if items.curselection() else None
 def button(txt,fn,accent=False):
  b=tk.Button(actions,text=txt,command=fn,relief='flat',font=('Segoe UI',10,'bold'),padx=9,pady=6,bg=pink if accent else '#403551',fg=bg if accent else fg,activebackground='#ffd3e6',cursor='hand2')
  b.pack(side='left',padx=3)
  return b
 def show(*_):
  k=key()
  if not k:return
  detail.delete(0,'end');paths.clear()
  local=is_local(k)
  builtin=k in mods
  if builtin:
   kind,bad,entry=current[k]
   info.configure(text=mods[k][2]+'   /   '+(tr('Local development') if local else 'github.com/'+mods[k][0]))
   for f,why in bad.items():
    detail.insert('end',why+'    '+f);paths.append(f)
   for f in entry['hash']:
    if f in cfg:detail.insert('end',tr('Excluded    ')+f);paths.append(f)
   if not paths:detail.insert('end',tr('No verified baseline for this version.') if kind==tr('Unknown version') else tr('No file differences detected.'))
   fix.configure(text=tr('Repair selected'),state='disabled' if local or not any(x in (tr('Missing'),tr('Modified')) for x in bad.values()) else 'normal')
   omit.configure(state='normal' if paths and not local else 'disabled')
   tip.configure(text=tr('Select missing or modified files to restore. Exclude intentional changes, or select an excluded file to include it again.'))
   if kind==tr('Unknown version'):tip.configure(text=tr('File versions could not be verified. Compare with the official release or mark this package as local. No automatic repair.'))
  else:
   pref=cfg.get(k,{})
   info.configure(text=k)
   detail.insert('end',(tr('Local development') if local else pref.get('repo',tr('No repository linked'))))
   if k in linked:detail.insert('end',tr('Different release available: ')+linked[k])
   fix.configure(text=tr('Check release'),state='normal' if pref.get('repo') and not local else 'disabled')
   omit.configure(state='disabled')
   tip.configure(text=tr('Use a public GitHub release with the same filename or a single ZIP. You approve each replacement.'))
  localbtn.configure(state='disabled' if local else 'normal')
  remote.configure(state='disabled' if builtin and not local else 'normal')
 def reload_list(chosen=None):
  current.clear();current.update(scan_items());cfg.clear();cfg.update(prefs())
  items.delete(0,'end');keys.clear()
  names=sorted(current,key=lambda k:current[k][0]!=tr('Review'))+extras()
  for k in names:
   if k in mods:name=mods[k][2];kind=current[k][0]
   else:name=k;kind=tr('Local development') if is_local(k) else (tr('Update available') if k in linked else 'GitHub' if k in cfg else tr('Unlinked'))
   keys.append(k);items.insert('end',name+'    /    '+kind)
  if keys:
   pos=keys.index(chosen) if chosen in keys else 0
   items.selection_set(pos);items.see(pos);show()
  else:info.configure(text=tr('No mod files found.'))
 def choose_local():
  k=key()
  if k:
   save_pref(k,dict(cfg.get(k,{}),mode='local'));linked.pop(k,None);reload_list(k)
 def github():
  k=key()
  if not k:return
  if k in mods:
   if messagebox.askyesno(tr('GitHub updates'),tr('Resume checks from github.com/')+mods[k][0]+tr('?\nChanged files will still require review.'),parent=w):
    save_pref(k,None);reload_list(k)
   return
  old=cfg.get(k,{}).get('repo','')
  url=simpledialog.askstring(tr('GitHub updates'),tr('Public repository URL for ')+k,initialvalue='https://github.com/'+old,parent=w)
  if not url:return
  try:
   repo=repo_name(url)
   save_pref(k,{'mode':'github','repo':repo})
   linked.pop(k,None);reload_list(k)
   tip.configure(text=tr('Saved. Click Check release to compare now. Future checks run at startup.'))
  except Exception as e:messagebox.showerror('GitHub',str(e),parent=w)
 def toggle():
  k=key()
  if k not in mods:return
  selected=[paths[i] for i in detail.curselection() if i<len(paths)]
  if not selected:tip.configure(text=tr('Select one or more files first.'));return
  for f in selected:save_pref(f,None if f in cfg else {'mode':'disabled' if not dest(f).exists() else 'local'})
  reload_list(k)
 def action():
  k=key()
  if not k or is_local(k):return
  try:
   if k in mods:
    fs=[paths[i] for i in detail.curselection() if i<len(paths)]
    if not fs:tip.configure(text=tr('Select one or more missing or modified files first.'));return
    if not all(current[k][1].get(f) in (tr('Missing'),tr('Modified')) for f in fs):raise ValueError(tr('Only missing or modified files can be restored.'))
    original={f:fingerprint(f) for f in fs}
    def job():return prepare_repair(k,fs,original)
   else:
    repo=cfg[k]['repo'];original={k:fingerprint(k)}
    def job():return linked_asset(k,repo)
   q=queue.Queue()
   def run():
    try:q.put(job())
    except Exception as e:q.put(e)
   def wait():
    if q.empty():w.after(120,wait);return
    for b in actions.winfo_children():b.configure(state='normal')
    items.configure(state='normal');w.protocol('WM_DELETE_WINDOW',leave)
    res=q.get()
    try:
     if isinstance(res,Exception):raise res
     repairing=k in mods
     if repairing:
      plan,entry=res
     else:
      plan=Preview(res,original,res.files,k)
      if sha(res.files[k])==original[k]:
       linked.pop(k,None);reload_list(k);tip.configure(text=tr('Matches ')+repo+' '+res.tag);return
     if not confirm(w,plan,language=='ru',repairing):
      reload_list(k);tip.configure(text=tr('Update cancelled'));return
     db=json.loads(state.read_text())
     check_owners(db,k,plan.changes)
     if repairing:
      require(not is_local(k) and scan_items()[k][2]==entry and not set(plan.changes).intersection(prefs()),tr('Source changed.'))
     else:
      require(prefs().get(k)=={'mode':'github','repo':repo},tr('Source changed.'))
     res=replace_files(plan.writes,original,{k:entry} if repairing and plan.writes else None,plan.keep)
     linked.pop(k,None)
     reload_list(k);tip.configure(text=tr('Done. Backup: ')+str(res) if plan.writes else tr('Local development'))
    except Exception as e:
     log(str(e));reload_list(k);messagebox.showerror(tr('Files unchanged or recovery required'),str(e),parent=w)
   for b in actions.winfo_children():b.configure(state='disabled')
   items.configure(state='disabled');w.protocol('WM_DELETE_WINDOW',lambda:None)
   tip.configure(text=tr('Checking release files…'))
   threading.Thread(target=run,daemon=True).start();w.after(120,wait)
  except Exception as e:messagebox.showerror(tr('Review files'),str(e),parent=w)
 def leave():
  w.destroy();refresh()
 localbtn=button(tr('Local development'),choose_local)
 remote=button(tr('GitHub updates'),github)
 omit=button(tr('Exclude / include'),toggle)
 fix=button(tr('Repair selected'),action,True)
 button(tr('Done'),leave)
 footer=tk.Frame(w,bg=bg);footer.pack(fill='x')
 tk.Button(footer,text='Язык • config.ini' if language=='ru' else 'Language • config.ini',command=lambda:os.startfile(str(config_path)),bg=bg,fg=pale,relief='flat',cursor='hand2').pack(side='right')
 tk.Button(footer,text=tr('Open file report'),command=lambda:os.startfile(str(home/'detected.txt')),bg=bg,fg=pale,relief='flat',cursor='hand2').pack(anchor='w')
 items.bind('<<ListboxSelect>>',show)
 w.protocol('WM_DELETE_WINDOW',leave)
 reload_list()
 w.update_idletasks()
 w.geometry('+%d+%d'%(max(0,(w.winfo_screenwidth()-w.winfo_width())//2),max(0,(w.winfo_screenheight()-w.winfo_height())//2)))
 w.focus_force()

def launch():
 require(not (home/'pending').exists(),tr('Recovery required'))
 os.startfile(str(game/'vodka-launcher.exe'),cwd=str(game))
def gui():
 import tkinter as tk
 from tkinter import messagebox
 from PIL import Image,ImageTk,ImageOps
 ctypes.windll.user32.SetProcessDPIAware()
 root=tk.Tk()
 root.withdraw()
 root.title(tr('VODKA   /   Mod updates'))
 root.resizable(False,False)
 bg='#100e19'
 muted='#bab4cb'
 pink='#ff85ba'
 mint='#69efd1'
 white='#fff5f3'
 root.configure(bg=bg)
 scale=min(max(root.winfo_fpixels('1i')/96,1),(root.winfo_screenheight()-100)/654,(root.winfo_screenwidth()-44)/670)
 def u(x):return round(x*scale)
 def font(size,bold=False):return ('Segoe UI',-u(size),'bold' if bold else 'normal')
 W=660
 c=tk.Canvas(root,width=u(W),height=u(654),bg=bg,highlightthickness=0,bd=0)
 c.pack()
 def text(x,y,s,size=15,color=white,bold=False,anchor='w'):
  return c.create_text(u(x),u(y),text=s,font=font(size,bold),fill=color,anchor=anchor)
 def rect(x,y,w,h,color):return c.create_rectangle(u(x),u(y),u(x+w),u(y+h),width=0,fill=color)
 art=ImageTk.PhotoImage(ImageOps.fit(Image.open(assets/'miami.png'),(u(W),u(164)),centering=(.5,.58)))
 c.create_image(0,0,anchor='nw',image=art)
 c.create_text(u(26),u(64),anchor='w',text='VODKA',font=('Segoe UI Black',-u(58),'italic'),fill=white)
 text(31,113,tr('M O D S   /   G T A   V I'),14,pink,True)
 headline=text(30,196,tr('Checking for updates'),21,white,True)
 count=text(630,196,'0 / 10',16,pink,True,'e')
 rect(30,222,600,4,'#35273f')
 bar=rect(30,222,0,4,pink)
 text(30,251,tr('Mod'),14,muted)
 text(334,251,tr('Source'),14,muted)
 text(237,251,tr('Version'),14,muted)
 text(630,251,tr('Status'),14,muted,False,'e')
 db=json.loads(state.read_text())
 rows={}
 sources={}
 for i,(k,(_,_,name)) in enumerate(mods.items()):
  y=284+i*31
  rect(30,y-16,600,1,'#282332')
  text(30,y,name,15,white,True)
  sources[k]=text(334,y,'…',14,muted)
  text(237,y,db.get(k,{}).get('version','—'),15,'#d7d0e6')
  rows[k]=text(630,y,tr('Checking…'),14,muted,False,'e')
 rect(0,588,W,66,'#1e192b')
 note=text(30,621,tr('Check only') if scan else tr('VODKA will start automatically'),14,'#ddd6e9')
 btn=tk.Button(root,text=tr('Update history'),command=lambda:os.startfile(str(home/'history.log')),font=font(14,True),fg='#281126',bg=pink,activebackground='#ffb4cf',activeforeground='#281126',relief='flat',bd=0,cursor='hand2',highlightthickness=1,highlightcolor=white,highlightbackground='#1e192b')
 btn.bind('<Enter>',lambda e:btn.configure(bg='#ffacd2'))
 btn.bind('<Leave>',lambda e:btn.configure(bg=pink))
 btn.bind('<Return>',lambda e:btn.invoke())
 c.create_window(u(630),u(621),window=btn,anchor='e',width=u(178),height=u(36))
 report=tk.Button(root,text=tr('Mod files'),command=lambda:open_review(),font=font(14,True),fg=white,bg='#39314c',activebackground='#54456a',activeforeground=white,relief='flat',bd=0,cursor='hand2',highlightthickness=1,highlightcolor=white,highlightbackground='#1e192b',state='disabled')
 report.bind('<Return>',lambda e:report.invoke())
 report.bind('<Enter>',lambda e:report.configure(bg='#514366'))
 report.bind('<Leave>',lambda e:report.configure(bg='#39314c'))
 c.create_window(u(440),u(621),window=report,anchor='e',width=u(144),height=u(36))
 root.protocol('WM_DELETE_WINDOW',root.iconify if not scan else root.destroy)
 root.geometry('+%d+%d'%((root.winfo_screenwidth()-u(W))//2,max(32,(root.winfo_screenheight()-u(654))//2-8)))
 root.update_idletasks()
 try:
  hwnd=ctypes.windll.user32.GetParent(root.winfo_id())
  ctypes.windll.dwmapi.DwmSetWindowAttribute(hwnd,20,ctypes.byref(ctypes.c_int(1)),4)
 except Exception:pass
 root.deiconify()
 seen=set()
 errors=[]
 updated=[]
 def finish():
  if not scan:
   try:launch()
   except Exception as e:messagebox.showerror('VODKA',str(e))
  root.destroy()
 timer=None
 proceed=tk.Button(root,text=tr('Close') if scan else tr('Launch VODKA'),command=finish,font=font(14,True),bg=mint,fg=bg,relief='flat',cursor='hand2')
 def hold():
  nonlocal timer
  if timer is not None:root.after_cancel(timer);timer=None
  c.itemconfigure(note,text='')
  if not proceed.winfo_manager():c.create_window(u(30),u(621),window=proceed,anchor='w',width=u(168),height=u(36))
 def refresh():
  current=scan_items()
  for k,(kind,bad,entry) in current.items():
   if bad and kind!=tr('Local development'):kind=('Расхождения: '+str(len(bad))) if language=='ru' else str(len(bad))+tr(' differences')
   c.itemconfigure(rows[k],text=kind,fill=mint if kind==tr('Verified') else '#ffbd83')
   if kind==tr('Local development'):c.itemconfigure(sources[k],text=tr('Local'))
   elif c.itemcget(sources[k],'text')==tr('Local'):c.itemconfigure(sources[k],text='GitHub')
  c.itemconfigure(headline,text=tr('Review mod files') if any(a[0]==tr('Review') for a in current.values()) else tr('Mod files reviewed'))
  threading.Thread(target=safe_detect,daemon=True).start()
 def open_review():
  hold()
  manage(root,refresh)
 def poll():
  nonlocal timer
  while not events.empty():
   k,s=events.get()
   if k=='preview':
    plan,answer=s
    approved=False
    try:
     root.deiconify()
     approved=confirm(root,plan,language=='ru')
    except Exception as exc:
     log(traceback.format_exc())
     messagebox.showerror('VODKA',str(exc),parent=root)
    finally:answer.put(approved)
    continue
   if k=='detect':
    found,total,extra=s
    for key,item in sources.items():
     val=found.get(key,'—')
     c.itemconfigure(item,text=val,fill=('#ffbd83' if val==tr('Mismatch') else muted))
    report.configure(text=tr('Mod files'))
    continue
   if k=='end':
    title=tr('Updated packages: ')+str(len(updated)) if updated else tr('Update check complete')
    if errors:title=tr('Some checks failed')
    c.itemconfigure(headline,text=title)
    c.itemconfigure(bar,fill='#ffbd83' if errors else mint)
    if errors:c.itemconfigure(note,text=tr('See update history'),fill='#ffbd83')
    else:c.itemconfigure(note,text=tr('Launching VODKA…') if not scan else tr('Check only • Game not launched'))
    report.configure(state='normal')
    issues=[k for k in rows if c.itemcget(rows[k],'text') in (tr('Review'),tr('Unknown version'))]
    if issues or linked:
     c.itemconfigure(headline,text=tr('Review mod files'))
     c.itemconfigure(bar,fill='#ffbd83')
     root.protocol('WM_DELETE_WINDOW',root.destroy)
     open_review()
     return
    if scan:
     root.update()
     root.protocol('WM_DELETE_WINDOW',root.destroy)
     return
    timer=root.after(4500 if errors or updated else 2800,finish)
    return
   if k=='error':
    errors.append(s)
    for row in rows.values():
     if c.itemcget(row,'text').startswith(tr('Downloaded')):c.itemconfigure(row,text=tr('Skipped'),fill='#ffbd83')
    continue
   if s.startswith(tr('Updated')):updated.append(k)
   failed=s in (tr('Check failed'),tr('Review'),tr('Unknown version'))
   if failed:errors.append(k)
   c.itemconfigure(rows[k],text=s,fill='#ffbd83' if failed else (muted if s==tr('Not detected') else mint))
   seen.add(k)
   c.itemconfigure(count,text=f'{len(seen)} / {len(mods)}')
   c.coords(bar,u(30),u(222),u(30+600*len(seen)/len(mods)),u(226))
  root.after(80,poll)
 log(tr('Check'))
 threading.Thread(target=check,daemon=True).start()
 root.after(80,poll)
 root.mainloop()

if __name__=='__main__':
 mutex=ctypes.windll.kernel32.CreateMutexW(None,False,'Local\\KelltomalVodkaModUpdater')
 if ctypes.windll.kernel32.GetLastError()!=183:
  try:
   if setup():
    if '--report' in sys.argv and scan:detect()
    else:gui()
  except Exception as exc:
   log(traceback.format_exc())
   if '--report' not in sys.argv:
    from tkinter import messagebox
    messagebox.showerror('VODKA Mod Updater',str(exc))
   sys.exit(1)
