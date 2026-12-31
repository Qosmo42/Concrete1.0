import ctypes as c
from ctypes import wintypes as w
import threading
import queue
import time
import pystray
from PIL import Image, ImageDraw
from pyvda import VirtualDesktop, get_virtual_desktops

user32 = c.windll.user32
kernel32 = c.windll.kernel32
commands = queue.Queue()
stop = threading.Event()
exit_requested = threading.Event()
thread_id = 0
HOOK = c.WINFUNCTYPE(c.c_ssize_t, c.c_int, w.WPARAM, w.LPARAM)
class Key(c.Structure):
    _fields_ = [('vk', w.DWORD), ('scan', w.DWORD), ('flags', w.DWORD), ('time', w.DWORD), ('extra', c.c_size_t)]
user32.SetWindowsHookExW.argtypes = [c.c_int, HOOK, w.HINSTANCE, w.DWORD]
user32.SetWindowsHookExW.restype = w.HANDLE
user32.CallNextHookEx.argtypes = [w.HANDLE,c.c_int,w.WPARAM,w.LPARAM]
user32.CallNextHookEx.restype = c.c_ssize_t
user32.UnhookWindowsHookEx.argtypes = [w.HANDLE]
kernel32.GetModuleHandleW.argtypes = [w.LPCWSTR]
kernel32.GetModuleHandleW.restype = w.HMODULE

def keyboard():
    global thread_id
    thread_id = kernel32.GetCurrentThreadId()
    held = set()
    def down(v): return bool(user32.GetAsyncKeyState(v) & 0x8000)
    @HOOK
    def callback(code, msg, ptr):
        if code >= 0:
            k = c.cast(ptr, c.POINTER(Key)).contents.vk
            # Win + Shift + Esc: exit on release, swallowing the shortcut.
            if k == 27:
                if msg in (0x101,0x105) and k in held:
                    held.discard(k)
                    exit_requested.set()
                    return 1
                if msg in (0x100,0x104) and (k in held or (down(16) and (down(91) or down(92)) and not down(17) and not down(18))):
                    held.add(k)
                    return 1
            if k in (37,38,39,40):
                if msg in (0x101,0x105) and k in held:
                    held.discard(k)
                    return 1
                if msg in (0x100,0x104) and (k in held or (down(17) and (down(91) or down(92)) and not down(16) and not down(18))):
                    if k not in held: commands.put(('arrow',k))
                    held.add(k)
                    return 1
        return user32.CallNextHookEx(None,code,msg,ptr)
    hook = user32.SetWindowsHookExW(13,callback,kernel32.GetModuleHandleW(None),0)
    if not hook:
        commands.put(('error','Keyboard hook failed'))
        return
    msg = w.MSG()
    try:
        while user32.GetMessageW(c.byref(msg),None,0,0)>0:
            user32.TranslateMessage(c.byref(msg)); user32.DispatchMessageW(c.byref(msg))
    finally: user32.UnhookWindowsHookEx(hook)

def picture(active, count):
    im=Image.new('RGBA',(64,64),(0,0,0,0)); d=ImageDraw.Draw(im)
    for i in range(4):
        x=3+i%2*31; y=3+i//2*31
        d.rounded_rectangle((x,y,x+26,y+26),radius=4,fill='#42a5ff' if i==active else ('#626e80' if i<count else '#252b35'),outline='#b8c7da',width=2)
    return im

def quit_app(icon,item):
    stop.set()
    if thread_id: user32.PostThreadMessageW(thread_id,0x12,0,0)
    icon.stop()

def watch_exit(icon):
    exit_requested.wait()
    quit_app(icon, None)

def worker(icon):
    c.windll.ole32.CoInitialize(None)
    last=None
    try:
        while not stop.is_set():
            try:
                desks=get_virtual_desktops(); current=VirtualDesktop.current().number-1
                state=(current,len(desks))
                if state!=last:
                    icon.icon=picture(current,len(desks)); icon.title=f'Plasma Desktops - {current+1} / {len(desks)}'; last=state
                try: action,value=commands.get(timeout=.25)
                except queue.Empty: continue
                if action=='error': icon.notify(value); continue
                if action=='setup':
                    for _ in range(max(0,4-len(desks))): VirtualDesktop.create()
                    continue
                if action=='switch': target=value
                else:
                    if current>=4: target=0
                    else:
                        target=current
                        if value==37 and current%2: target-=1
                        if value==39 and not current%2: target+=1
                        if value==38 and current>=2: target-=2
                        if value==40 and current<2: target+=2
                if 0<=target<min(4,len(desks)) and target!=current: desks[target].go()
            except Exception as e:
                icon.title='Plasma Desktops - API error'
                if last!='error': icon.notify(str(e)[:180]); last='error'
                stop.wait(1)
    finally: c.windll.ole32.CoUninitialize()

def main():
    mutex=kernel32.CreateMutexW(None,False,'Local\\PlasmaDesktopManagerPython')
    if kernel32.GetLastError()==183: return
    def switch(i):
        def callback(icon,item): commands.put(('switch',i))
        return callback
    menu=pystray.Menu(*(pystray.MenuItem(f'Desktop {i+1}',switch(i)) for i in range(4)),pystray.MenuItem('Create missing desktops (up to 4)',lambda icon,item: commands.put(('setup',None))),pystray.MenuItem('Exit',quit_app))
    icon=pystray.Icon('plasma_desktops',picture(-1,0),'Plasma Desktops',menu)
    def setup(icon):
        icon.visible=True
        threading.Thread(target=watch_exit,args=(icon,),daemon=True).start()
        threading.Thread(target=keyboard,daemon=True).start()
        threading.Thread(target=worker,args=(icon,),daemon=True).start()
    icon.run(setup)

if __name__=='__main__': main()
