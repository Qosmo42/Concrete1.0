#!/usr/bin/python
import json
import os
from pathlib import Path
import subprocess
import time
import gi
gi.require_version("Gtk", "3.0")
from gi.repository import Gtk, Gdk, GLib, GdkPixbuf
import cairo

OPTIONS = ("3段階カーブ", "自動", "中速", "最大", "従来の2段階")
LEVELS = ("自動", "最大", "中速")
import fan

HERE = Path(__file__).resolve().parent
CONFIG = Path(GLib.get_user_config_dir()) / "zbook-fan" / "settings.json"
CSS = b"""
window, .base {background:#101619; color:#eef4f5;}
* {font-family:"Inter","Noto Sans CJK JP",sans-serif; font-size:14px;}
.title {font-size:21px;font-weight:800;}
.dim {color:#a1b2bb;font-size:13px;}
.card {background:#1a2329;border:1px solid #2b363e;border-radius:16px;padding:18px;}
.metric {font-size:34px;font-weight:700;font-family:"DejaVu Sans";}
.unit {color:#99adb8;font-size:13px;font-weight:bold;}
.hot {color:#ffb073;}
.cool {color:#64e7c2;}
.badge {background:#233c39;color:#74e8c7;border-radius:18px;padding:6px 14px;font-weight:bold;}
.heading {font-size:16px;font-weight:bold;}
button {background:#29363e;color:#deebef;border:none;border-radius:10px;box-shadow:none;text-shadow:none;padding:9px 16px;font-weight:bold;}
button:hover {background:#374852;}
combobox button {padding:5px 10px;}
button.go {background:#67e5c0;color:#102521;padding:12px 22px;}
button.go:hover {background:#98f4d9;}
button.stop {background:#ffbb88;color:#211810;}
button:disabled {opacity:0.55;}
scale {padding:9px;}
scale trough,scale highlight {min-height:6px;border:none;background:#34414b;border-radius:6px;}
scale slider {min-height:17px;min-width:17px;margin:-6px;background:#e7fff8;box-shadow:none;border:0;}
scale.cool highlight {background:#5cdabc;}
scale.hot highlight {background:#ffad71;}
scale.hot slider {background:#ffcfab;}
scale.cool slider {background:#95f5d9;}
"""
def style(widget, name):
    widget.get_style_context().add_class(name)
    return widget


def box(vertical=False, gap=12):
    return Gtk.Box(orientation=Gtk.Orientation.VERTICAL if vertical else Gtk.Orientation.HORIZONTAL,
                   spacing=gap)


def add(parent, child, expand=False):
    parent.pack_start(child, expand, expand, 0)
    return child


def label(parent, text, name="dim", expand=False):
    return add(parent, style(Gtk.Label(label=text, xalign=0), name), expand)


def preferences():
    try:
        low, high = json.loads(CONFIG.read_text())
        if type(low) is type(high) is int and 30 <= low < high <= 100:
            return min(low, 89), min(high, 90)
    except (OSError, ValueError, TypeError):
        pass
    return 75, 85


class Panel:
    def __init__(self, win):
        self.win = win
        self.proc = None
        self.ready = self.closing = False
        self.points = []
        self.sensors = []
        self.low, self.high = preferences()
        win.set_title("ZBook Fan")
        win.set_icon_from_file(str(HERE / "icon.svg"))
        win.set_default_size(810, 660)
        win.connect("delete-event", self.close)
        root = box(True, 12)
        root.set_border_width(18)
        win.add(root)
        head = add(root, box())
        icon = GdkPixbuf.Pixbuf.new_from_file_at_scale(str(HERE / "icon.svg"), 42, 42, True)
        add(head, Gtk.Image.new_from_pixbuf(icon))
        title = add(head, box(True, 0), True)
        label(title, "ZBook Fan", "title")
        label(title, "HP ZBook Studio G8")
        self.badge = label(head, "モニター中", "badge")
        stats = add(root, box())
        stats.set_homogeneous(True)
        self.values = []
        self.selectors = []
        for name, unit in [("CPU 温度", "°C"), ("ファン 1", "RPM"), ("ファン 2", "RPM")]:
            card = add(stats, style(box(True, 3), "card"), True)
            label(card, name)
            row = add(card, box(False, 6))
            self.values.append(label(row, "–", "metric"))
            label(row, unit, "unit")
            if unit == "RPM":
                selector = Gtk.ComboBoxText()
                for option in OPTIONS:
                    selector.append_text(option)
                selector.set_active(fan.CURVE)
                self.selectors.append(add(card, selector))
                selector.connect("changed", self.profile_changed)
            else:
                self.gpu = label(card, "GPU  – °C")
        plots = add(root, box(), True)
        plots.set_homogeneous(True)
        graph = add(plots, style(box(True, 8), "card"), True)
        row = add(graph, box())
        label(row, "CPU 温度の推移", "heading", True)
        label(row, "直近 2 分   /   2 秒ごと")
        self.chart = add(graph, Gtk.DrawingArea(), True)
        self.chart.set_size_request(270, 112)
        self.chart.connect("draw", self.draw)
        preview = add(plots, style(box(True, 8), "card"), True)
        row = add(preview, box())
        label(row, "3段階カーブ", "heading", True)
        label(row, "CPU 温度の上昇時")
        self.curve = add(preview, Gtk.DrawingArea(), True)
        self.curve.set_size_request(270, 112)
        self.curve.connect("draw", self.draw_curve)
        settings = add(root, style(box(True, 6), "card"))
        row = add(settings, box())
        label(row, "温度連動の設定", "heading", True)
        reset = add(row, Gtk.Button(label="初期値に戻す"))
        reset.connect("clicked", self.reset)
        self.sliders = {}
        for key, name, color in [("high","最大冷却に切替","hot"), ("low","中速に切替","cool")]:
            row = add(settings, box())
            label(row, name, color).set_size_request(122, -1)
            scale = add(row, style(Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, 30, 90, 1), color), True)
            scale.set_draw_value(False)
            scale.set_round_digits(0)
            scale.set_value(getattr(self, key))
            value = label(row, "", "heading")
            value.set_size_request(95, -1)
            self.sliders[key] = scale, value
            scale.connect("value-changed", self.changed, key)
        self.explain = label(settings, "")
        label(settings, "CPU 90°C または GPU 80°C 以上で、選択にかかわらず両方を最大にします。")
        self.refresh()
        footer = add(root, box())
        self.info = label(footer, "開始すると認証後に回転数を表示します。", "dim", True)
        self.info.set_line_wrap(True)
        self.info.set_max_width_chars(34)
        self.button = add(footer, style(Gtk.Button(label="制御を開始"), "go"))
        self.button.connect("clicked", self.toggle)
        self.tick()
        GLib.timeout_add(2000, self.tick)

    def reset(self, *_):
        self.low, self.high = 75, 85
        for selector in self.selectors:
            selector.set_active(fan.CURVE)
        self.refresh()
        self.save()

    def changed(self, scale, key):
        value = int(scale.get_value())
        if key == "low":
            self.low = min(value, self.high - 1)
        else:
            self.high = max(value, self.low + 1)
        self.refresh()
        self.save()

    def save(self):
        try:
            CONFIG.parent.mkdir(parents=True, exist_ok=True)
            CONFIG.write_text(json.dumps([self.low, self.high]))
        except OSError:
            self.info.set_text("設定を保存できません。今回のみ反映します。")

    def refresh(self):
        for key, (scale, text) in self.sliders.items():
            value = getattr(self, key)
            scale.set_value(value)
            text.set_text(f"{value} °C 以上")
        self.explain.set_text(f"下降時は {self.high-3}°C 以下で最大を解除、{self.low-3}°C 以下で自動へ。従来の2段階は {self.low}°C 以下で自動へ。")
        self.curve.queue_draw()
        self.chart.queue_draw()

    def profile_changed(self, *_):
        if self.ready:
            self.info.set_text("次の測定で反映します。")
        else:
            self.info.set_text("開始すると選択したモードが反映されます。")

    def draw_curve(self, area, cr):
        w, h = area.get_allocated_width(), area.get_allocated_height()
        # Space the labels separately from the breakpoints when thresholds touch.
        def x(t):
            return 52 + (w-78)*(t-25)/80
        cr.set_font_size(13)
        cr.set_line_width(3)
        last_y = None
        for index, (name, a, b, color) in enumerate([
            ("自動",25,min(90,self.low),(.63,.82,1)),
            ("中速",min(90,self.low),min(90,self.high),(.38,.88,.76)),
            ("最大",min(90,self.high),105,(1,.67,.42))]):
            y = h-34-index*(h-46)/2
            cr.set_source_rgb(*color)
            cr.move_to(0,y+5)
            cr.show_text(name)
            cr.move_to(x(a),y if last_y is None else last_y)
            cr.line_to(x(a),y)
            cr.line_to(x(b),y)
            cr.stroke()
            last_y = y
            if index and a != b:
                cr.arc(x(a),y,4,0,6.284)
                cr.fill()
                cr.move_to(x(a)- (42 if index == 1 else 0),h-6)
                cr.show_text(f"{a}°C")
        if self.points and self.points[-1][1] is not None:
            pos = x(min(105,max(25,self.points[-1][1])))
            cr.set_line_width(1)
            cr.set_source_rgba(1,1,1,.7)
            cr.set_dash([3,3])
            cr.move_to(pos,0)
            cr.line_to(pos,h-24)
            cr.stroke()

    def draw(self, area, cr):
        w, h = area.get_allocated_width()-10, area.get_allocated_height()-18
        cr.set_font_size(12)
        def y(t):
            return 8 + h*(105-min(105,max(25,t)))/80
        def line(t, rgb, dash):
            cr.set_source_rgb(*rgb)
            cr.set_dash(dash)
            cr.move_to(34,y(t))
            cr.line_to(w,y(t))
            cr.stroke()
        cr.set_line_width(1)
        for t in range(40,101,20):
            line(t,(.19,.24,.27),[])
            cr.set_source_rgb(.59,.67,.72)
            cr.move_to(0,y(t)+4)
            cr.show_text(str(t))
        line(self.high,(.96,.60,.35),[5,5])
        line(self.low,(.27,.77,.63),[5,5])
        cr.set_dash([])
        now = self.points[-1][0]
        cr.set_line_width(2.5)
        for stamp, temp in self.points:
            if temp is None:
                cr.new_sub_path()
                continue
            x = w-(w-34)*(now-stamp)/120
            cr.line_to(x,y(temp))
        cr.set_source_rgb(.65,.84,1)
        cr.stroke()
        if self.points[-1][1] is not None:
            cr.arc(w,y(self.points[-1][1]),4,0,6.284)
            cr.fill()

    def tick(self):
        try:
            if not self.sensors:
                _, self.sensors = fan.discover()
            temp = fan.temperature(self.sensors)
        except (OSError, RuntimeError, ValueError):
            self.sensors = []
            temp = None
            if self.proc:
                self.stop()
            self.info.set_text("CPU温度を取得できません。")
        self.values[0].set_text(f"{temp:.0f}" if temp is not None else "–")
        now = time.monotonic()
        self.points = [p for p in self.points if now-p[0] <= 120] + [(now,temp)]
        self.chart.queue_draw()
        self.curve.queue_draw()
        if self.ready:
            self.send()
        return True

    def toggle(self, *_):
        if self.proc:
            self.stop()
            return
        try:
            self.proc = subprocess.Popen(
                ["/usr/bin/pkexec","--disable-internal-agent","/usr/bin/python","-I",
                 str(HERE / "fan.py"),"gui"], stdin=subprocess.PIPE,
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, bufsize=0)
        except OSError as exc:
            self.info.set_text(str(exc))
            return
        os.set_blocking(self.proc.stdout.fileno(), False)
        self.buffer = b""
        self.error = ""
        self.badge.set_text("認証待ち")
        self.info.set_text("システムの認証画面で承認してください。")
        self.button.set_label("キャンセル")
        style(self.button, "stop")
        GLib.timeout_add(150, self.poll)

    def send(self, prefix=b""):
        try:
            profiles = " ".join(str(item.get_active()) for item in self.selectors)
            self.proc.stdin.write(prefix + f"{self.low} {self.high} {profiles}\n".encode())
        except BrokenPipeError:
            self.stop()

    def poll(self):
        status = self.proc.poll()
        self.buffer += self.proc.stdout.read() or b""
        while b"\n" in self.buffer:
            line, self.buffer = self.buffer.split(b"\n", 1)
            msg = line.decode(errors="replace")
            if msg.startswith("エラー"):
                self.error = msg
            if self.proc.stdin.closed:
                continue
            if msg == "READY":
                self.ready = True
                self.send(b"!")
            elif msg.startswith("CURVE "):
                _, raw, first, second, temp, gpu = msg.split()
                mode = int(raw)
                one, two = LEVELS[mode & 15], LEVELS[mode >> 4]
                self.badge.set_text(f"1  {one}   /   2  {two}")
                self.values[1].set_text(first)
                self.values[2].set_text(second)
                self.gpu.set_text("GPU  –" if gpu == "None" else f"GPU  {float(gpu):.0f} °C")
                if float(temp) >= 90 or (gpu != "None" and float(gpu) >= 80):
                    self.info.set_text("高温のため両方のファンを最大にしています。")
                elif gpu == "None":
                    self.info.set_text("GPU温度が不明です。中速の代わりに自動を使います。")
                else:
                    self.info.set_text("制御中です。停止すると両方とも自動に戻ります。")
                self.button.set_label("制御を停止")
            elif msg.startswith("DATA "):
                _, mode, first, second, temp = msg.split()
                self.values[1].set_text(first)
                self.values[2].set_text(second)
                self.badge.set_text("最大冷却" if mode == "1" else "温度連動  ·  自動")
                self.info.set_text("設定は次の測定で反映します。停止すると自動に戻ります。")
                self.button.set_label("制御を停止")
        if status is None:
            return True
        self.ready = False
        self.proc.stdin.close()
        self.proc.stdout.close()
        self.proc = None
        self.gpu.set_text("GPU  – °C")
        for val in self.values[1:]:
            val.set_text("–")
        self.button.get_style_context().remove_class("stop")
        self.button.set_label("制御を開始")
        self.button.set_sensitive(True)
        self.badge.set_text("モニター中")
        if status in (126,127):
            self.info.set_text("認証がキャンセルされたか、拒否されました。")
        elif status:
            self.info.set_text(self.error or "制御エラー。ECの状態を確認してください。")
            self.badge.set_text("要確認")
            self.closing = False
        else:
            self.info.set_text("制御を停止しました。")
        if self.closing:
            self.win.destroy()
        return False

    def stop(self):
        self.ready = False
        self.proc.stdin.close()
        self.button.set_sensitive(False)
        self.badge.set_text("停止中")
        self.info.set_text("認証画面が開いている場合はキャンセルしてください。")

    def close(self, *_):
        if self.proc:
            self.closing = True
            self.stop()
            return True
        return False


def activate(app):
    if app.get_active_window():
        app.get_active_window().present()
        return
    css = Gtk.CssProvider()
    css.load_from_data(CSS)
    Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), css, 800)
    win = Gtk.ApplicationWindow(application=app)
    Panel(win)
    win.show_all()


if __name__ == "__main__":
    app = Gtk.Application(application_id="local.zbook.Fan")
    app.connect("activate", activate)
    app.run()
