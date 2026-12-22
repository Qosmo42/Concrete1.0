from dataclasses import dataclass, field
from hashlib import sha256
from pathlib import PureWindowsPath
import tkinter as tk
from tkinter.scrolledtext import ScrolledText

SHARED = {'vicehook.dll', 'xinput1_4.dll', 'vise_core.dll', 'hid.dll'}


@dataclass(frozen=True)
class Package:
    repo: str
    tag: str
    name: str
    digest: str
    files: dict


@dataclass
class Preview:
    package: Package
    original: dict
    changes: dict
    title: str = ''
    version: str = ''
    keep: set = field(default_factory=set)

    @property
    def existing(self):
        return [f for f in self.changes if f.lower().endswith('.dll') and self.original[f] != 'missing']

    @property
    def writes(self):
        return {f: data for f, data in self.changes.items() if f not in self.keep}


    @property
    def shared(self):
        return [f for f in self.changes if PureWindowsPath(f).name.casefold() in SHARED]

    def describe(self, ru):
        def t(en, russian):
            return russian if ru else en
        p = self.package
        new = sum(self.original[f] == 'missing' for f in self.changes)
        count = len(self.writes) - new
        summary = t(f'Replace {count}   ·   Add {new}   ·   Back up {count}',
                    f'Заменить {count}   ·   Добавить {new}   ·   Создать копий {count}')
        lines = [f'github.com/{p.repo}    {p.tag}', p.name,
                 t('Package SHA-256','SHA-256 пакета'), p.digest, '']
        shared = set(self.shared)
        for f in sorted(self.changes, key=lambda x: (x not in shared, x.casefold())):
            old = self.original[f]
            verb = t('Add','Добавить') if old == 'missing' else t('Replace','Заменить')
            if f in self.keep:
                lines.extend([t('Keep','Оставить') + '   ' + f, t('Current SHA-256','SHA-256 текущего файла'), old, ''])
                continue
            if f in shared:
                verb += t(' shared DLL',' общую DLL')
            lines.append(f'{verb}   {f}')
            if old != 'missing':
                lines.extend([t('Current SHA-256','SHA-256 текущего файла'), old])
            lines.extend([t('New file SHA-256','SHA-256 устанавливаемого файла'),
                          sha256(self.changes[f]).hexdigest(), ''])
        warning = t('A matching SHA-256 does not verify the publisher. Only install code you trust.',
                    'Совпадение SHA-256 не подтверждает личность автора. Устанавливайте код только из доверенных источников.')
        if self.shared:
            warning = t('Changing a shared DLL can affect other mods. ',
                        'Изменение общей DLL может повлиять на другие моды. ') + warning
        return summary, lines, warning


def confirm(parent, plan, ru, repair=False):
    def t(en, russian):
        return russian if ru else en
    from pathlib import Path
    from PIL import Image, ImageTk, ImageOps
    win = tk.Toplevel(parent)
    win.withdraw()
    previous = parent.grab_current()
    bg, fg, muted = '#120f1c', '#fff8fc', '#c9c2d6'
    pink, mint, panel = '#ff95bf', '#76efd8', '#221d30'
    win.configure(bg=bg)
    win.title(t('VODKA  •  Repair files', 'VODKA  •  Восстановление файлов') if repair else
              t('VODKA  •  Mod update', 'VODKA  •  Обновление мода'))
    win.transient(parent)
    sw, sh = win.winfo_screenwidth(), win.winfo_screenheight()
    scale = min(win.winfo_fpixels('1i')/96, (sw-36)/620, (sh-84)/620)
    def u(n):
        return max(1, round(n*scale))
    def font(size, bold=False):
        return ('Segoe UI', -u(size), 'bold' if bold else 'normal')
    def center(widget, width, height):
        widget.geometry(f'{width}x{height}+{(sw-width)//2}+{(sh-height)//2}')

    accepted = False
    keep = tk.BooleanVar(win, False)
    pkg = plan.package
    width = u(608)
    pad = u(26)
    def finish(ok=False):
        nonlocal accepted
        accepted = ok
        if not ok:
            plan.keep.clear()
        win.destroy()

    def button(container, text, cmd, primary=False, name=None):
        b = tk.Button(container, name=name, text=text, command=cmd, font=font(16,True),
                      bg=pink if primary else '#393249', fg=bg if primary else fg,
                      activebackground='#ffbbd7' if primary else '#514662',
                      activeforeground=bg if primary else fg, cursor='hand2',
                      relief='flat', bd=0, highlightthickness=1, highlightcolor=mint,
                      highlightbackground=panel, pady=u(11), padx=u(16))
        b.bind('<Return>', lambda e: b.invoke())
        b.bind('<Enter>', lambda e: b.configure(bg=b['activebackground']))
        b.bind('<Leave>', lambda e: b.configure(bg=pink if primary else '#393249'))
        return b

    def details(hashes=False):
        dialog = tk.Toplevel(win, name='details')
        dialog.withdraw()
        dialog.transient(win)
        dialog.configure(bg=bg, padx=pad, pady=u(20))
        dialog.title(t('VODKA  •  Update details','VODKA  •  Подробности обновления'))
        tabs = tk.Frame(dialog,bg=bg)
        tabs.pack(fill='x',pady=(0,u(16)))
        back = button(dialog,t('Back','Назад'),dialog.destroy,name='back')
        back.pack(side='bottom',anchor='e',pady=(u(14),0))
        text = ScrolledText(dialog,wrap='char',bg=panel,fg=fg,relief='flat',padx=u(14),
                            pady=u(12),font=('Consolas',-u(14)),selectbackground='#604869')
        text.pack(fill='both',expand=True)
        text.tag_configure('title',foreground=mint,font=font(15,True),spacing1=u(7))
        text.tag_configure('label',foreground=muted,font=font(14),spacing1=u(6))
        def show(digests):
            for i,b in enumerate(tabs.winfo_children()):
                b.configure(fg=mint if i==digests else muted,underline=-1,
                            bg=panel if i==digests else bg)
            text.configure(state='normal')
            text.delete('1.0','end')
            if digests:
                _, lines, _ = plan.describe(ru)
                for i,line in enumerate(lines):
                    tag = 'title' if not i or not lines[i-1] else 'label' if 'SHA-256' in line else ''
                    text.insert('end',line+'\n',tag)
            else:
                text.insert('end',pkg.name+'\n','label')
                groups = [(t('Replace and back up','Заменить с резервной копией'),
                           [f for f in plan.writes if plan.original[f]!='missing']),
                          (t('Add','Добавить'),[f for f in plan.writes if plan.original[f]=='missing']),
                          (t('Keep unchanged','Оставить без изменений'),plan.keep)]
                for title,paths in groups:
                    if paths:
                        text.insert('end',f'{title}  ·  {len(paths)}\n','title')
                        for f in sorted(paths,key=str.casefold):
                            text.insert('end',f+'\n')
            text.configure(state='disabled')
            text.yview_moveto(0)
        for i,title in enumerate([t('File changes','Изменения файлов'),'SHA-256']):
            tk.Button(tabs,text=title,command=lambda n=i: show(n),font=font(15,True),
                      relief='flat',cursor='hand2',activebackground=panel,activeforeground=mint,
                      padx=u(12),pady=u(7)).pack(side='left')
        show(hashes)
        dialog.bind('<Escape>',lambda e:dialog.destroy())
        center(dialog,u(660) if sw>u(700) else width,u(540))
        dialog.deiconify()
        dialog.grab_set()
        back.focus_set()
        win.wait_window(dialog)
        win.grab_set()

    hero = tk.Canvas(win,width=width,height=u(122),highlightthickness=0,bg=bg)
    hero.pack(fill='x')
    with Image.open(Path(__file__).with_name('miami.png')) as source:
        hero.art = ImageTk.PhotoImage(ImageOps.fit(source,(width,u(122)),centering=(.5,.56)))
    hero.create_image(0,0,anchor='nw',image=hero.art)
    hero.create_text(pad,u(55),anchor='w',text='VODKA',fill=fg,
                     font=('Segoe UI Black',-u(45),'italic'))
    hero.create_text(pad,u(94),anchor='w',text=t('MOD REPAIR','ВОССТАНОВЛЕНИЕ') if repair else
                     t('MOD UPDATE','ОБНОВЛЕНИЕ МОДА'),font=font(14,True),fill=pink)

    def label(value, size=15, color=fg, bold=False, top=0):
        widget=tk.Label(win,text=value,bg=bg,fg=color,font=font(size,bold),anchor='w',
                        justify='left',wraplength=width-2*pad-4,bd=0,padx=0,pady=0)
        widget.pack(fill='x',padx=pad,pady=(u(top),0))
        return widget

    title = plan.title or pkg.repo.split('/')[-1]
    label(title if len(title)<=54 else title[:25]+'…'+title[-25:],23,fg,True,17)
    version = (plan.version + '  →  ' if plan.version else '') + pkg.tag
    label(version+'     ·     github.com/'+pkg.repo,15,muted,False,3)
    if plan.existing:
        label(t('Which DLLs should the mod use?', 'Какие DLL использовать?'),17,fg,True,18)
        choices=[]
        def choice(name, value, title, hint):
            row=tk.Radiobutton(win,name=name,variable=keep,value=value,indicatoron=False,
                relief='flat',offrelief='flat',overrelief='flat',bd=0,anchor='w',
                cursor='hand2',font=font(16,True),padx=u(12),pady=u(7),
                activebackground='#372d46',activeforeground=fg,highlightthickness=1,
                highlightbackground=bg,highlightcolor=pink,command=lambda:refresh())
            row.pack(fill='x',padx=pad,pady=(u(7),0))
            hint_label=label(hint,14,muted,False,2)
            hint_label.configure(cursor='hand2',padx=u(13))
            hint_label.bind('<Button-1>',lambda e:row.invoke())
            choices.append((row,title))
        choice('replace',False,t('Use the DLLs from this mod','Установить DLL из мода'),
               t('Replacing shared DLLs may affect other mods.','Замена общих DLL может повлиять на другие моды.')
               if plan.shared else t('Your current DLLs will be backed up.','Сохраним резервные копии текущих DLL.'))
        choice('keep',True,t('Keep my DLLs','Оставить мои DLL'),
               t('Also applies to future updates. Older DLLs may be incompatible.',
                 'Запомним выбор. Со старыми DLL мод может не запуститься.'))
    elif plan.shared:
        label(t('Other mods may also use these DLLs.', 'Эти DLL могут использовать и другие моды.'),15,'#ffcb92',False,16)
    summary=label('',15,fg,True,17)
    links=tk.Frame(win,bg=bg)
    links.pack(fill='x',padx=pad,pady=(u(5),0))
    for key,txt in [('files',t('View files','Список файлов')),('hashes',t('SHA-256 checksums','Контрольные суммы SHA-256'))]:
        b=tk.Button(links,name=key,text=txt,font=font(14),fg=mint,bg=bg,bd=0,
                    activebackground=panel,activeforeground=fg,cursor='hand2',relief='flat',
                    command=lambda k=key:details(k=='hashes'),padx=0,pady=u(4))
        b.pack(side='left',padx=(0,u(20)))
        b.bind('<Return>',lambda e,btn=b:btn.invoke())
    label(t('File verified. This does not verify the publisher.',
            'Целостность файла проверена. Подлинность автора не подтверждена.'),14,muted,False,5)
    buttons=tk.Frame(win,bg=panel,name='actions',padx=pad,pady=u(16))
    buttons.pack(fill='x',pady=(u(17),0))
    cancel=button(buttons,t('Skip','Пропустить'),finish)
    cancel.pack(side='left',ipadx=u(8))
    action=t('Repair','Восстановить') if repair else t('Update','Обновить')
    accept=button(buttons,action,lambda:finish(True),True)
    accept.pack(side='right',ipadx=u(32))

    def refresh():
        plan.keep=set(plan.existing) if keep.get() else set()
        if plan.existing:
            for i,(row,title) in enumerate(choices):
                selected=i==keep.get()
                row.configure(text=('●   ' if selected else '○   ')+title,
                              bg=panel,selectcolor='#243737',fg=mint if selected else fg)
        new=sum(plan.original[f]=='missing' for f in plan.writes)
        count=len(plan.writes)-new
        parts = []
        if count:
            parts.append(t(f'Replace and back up {count}', f'Заменить с резервной копией  {count}'))
        if new:
            parts.append(t(f'Add {new}', f'Добавить  {new}'))
        if plan.keep:
            parts.append(t(f'Keep {len(plan.keep)} DLLs', f'Сохранить DLL  {len(plan.keep)}'))
        summary.configure(text='    ·    '.join(parts) if plan.writes else
                          t('No files will change.', 'Файлы останутся без изменений.'))
        accept.configure(text=action if plan.writes else t('Save choice','Запомнить выбор'))

    win.bind('<Escape>',lambda e:finish())
    win.protocol('WM_DELETE_WINDOW',finish)
    refresh()
    win.update_idletasks()
    center(win,width,win.winfo_reqheight())
    win.resizable(False,False)
    win.deiconify()
    win.grab_set()
    cancel.focus_set()
    parent.wait_window(win)
    if previous and previous.winfo_exists():
        previous.grab_set()
    return accepted
