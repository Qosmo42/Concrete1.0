#!/usr/bin/python3
"""ZOE StockBook: optional MotionScan inventory companion."""
import queue
import threading
import tkinter as tk
from tkinter import ttk, messagebox, filedialog
import subprocess
import sys
import stockbook_core as core

BG = "#14272d"
ACCENT = "#136b6d"

class StockBook:
    def __init__(self, root):
        self.root = root
        self.db = core.Inventory(core.db_path())
        self.jobs = queue.Queue()
        self.busy = False
        self.pending = None
        self.loaded = None
        self.loading = False
        self.baseline = None
        self.root.title("ZOE StockBook")
        self.root.geometry("970x650")
        self.root.minsize(730, 510)
        self.root.protocol("WM_DELETE_WINDOW", self.close)
        self.code = tk.StringVar()
        self.provider = tk.StringVar(value="Open Facts")
        self.query = tk.StringVar()
        self.status = tk.StringVar(value="Ready — scan or enter a barcode.")
        self.vars = {k: tk.StringVar() for k in ("name","brand","quantity","location","price","notes","source")}
        self.vars["quantity"].set("0")
        self.vars["source"].set("Manual")
        self.build()
        self.baseline = self.snapshot()
        self.refresh()
        self.code.trace_add("write", self.on_code)
        self.query.trace_add("write", lambda *_: self.refresh())
        self.root.after(100, self.poll)

    def build(self):
        style = ttk.Style()
        style.theme_use("clam")
        style.configure("TButton", padding=(8, 6), font=("Sans", 10))
        style.configure("Accent.TButton", background=ACCENT, foreground="white", font=("Sans", 10, "bold"))
        style.map("Accent.TButton", background=[("active", "#0c5557"), ("disabled", "#87999b")])
        style.configure("Treeview", rowheight=29, font=("Sans", 10))
        style.configure("Treeview.Heading", font=("Sans", 10, "bold"))
        style.configure("TLabel", font=("Sans", 10))
        head = tk.Frame(self.root, bg=BG, padx=16, pady=12)
        head.pack(fill="x")
        tk.Label(head, text="ZOE  /  StockBook", bg=BG, fg="white", font=("Sans", 18, "bold")).pack(side="left")
        tk.Label(head, text="Inventory  •  MotionScan", bg=BG, fg="#b7d4d1", font=("Sans", 10)).pack(side="right")
        body = ttk.Frame(self.root, padding=12)
        body.pack(fill="both", expand=True)
        scanbar = ttk.Frame(body)
        scanbar.pack(fill="x", pady=(0,8))
        ttk.Label(scanbar, text="Barcode").grid(row=0,column=0,sticky="w", padx=(0,6))
        self.entry = ttk.Entry(scanbar,textvariable=self.code,font=("Sans",13))
        self.entry.grid(row=0,column=1,sticky="ew", padx=(0,6))
        self.entry.bind("<Return>", lambda _: self.load_code())
        self.scanbutton = ttk.Button(scanbar,text="Scan",style="Accent.TButton",command=self.start_scan)
        self.scanbutton.grid(row=0,column=2,padx=(0,6))
        self.lookupbutton = ttk.Button(scanbar,text="Look up",command=self.load_code)
        self.lookupbutton.grid(row=0,column=3,padx=(0,10))
        ttk.Label(scanbar,text="Unknown GTIN lookup").grid(row=0,column=4,padx=(0,4))
        self.provider_box = ttk.Combobox(scanbar,textvariable=self.provider,values=("Offline","Open Facts","UPCitemdb"),state="readonly",width=12)
        self.provider_box.grid(row=0,column=5)
        scanbar.columnconfigure(1,weight=1)
        self.entry.focus_set()
        ttk.Label(body,text="Select Offline to keep all scans local. Non-GTIN codes are never sent online.").pack(anchor="w",pady=(0,8))
        form = ttk.LabelFrame(body,text="Item details",padding=10)
        form.pack(fill="x")
        items = [("Description","name",0,0),("Brand / maker","brand",1,0),("Quantity","quantity",2,0),
                 ("Storage location","location",0,2),("Unit price (£)","price",1,2),("Notes","notes",2,2)]
        self.fields = []
        for label,key,row,col in items:
            ttk.Label(form,text=label).grid(row=row,column=col,sticky="w",padx=(0,8),pady=4)
            f=ttk.Entry(form,textvariable=self.vars[key])
            f.grid(row=row,column=col+1,sticky="ew",padx=(0,12),pady=4)
            self.fields.append(f)
        form.columnconfigure(1,weight=2)
        form.columnconfigure(3,weight=2)
        ttk.Label(form,text="Source").grid(row=3,column=0,sticky="w")
        ttk.Label(form,textvariable=self.vars["source"]).grid(row=3,column=1,sticky="w")
        actions=ttk.Frame(form)
        actions.grid(row=3,column=2,columnspan=2,sticky="e")
        self.minus=ttk.Button(actions,text="−1",command=lambda:self.adjust(-1),width=4)
        self.minus.pack(side="left",padx=3)
        self.plus=ttk.Button(actions,text="+1",command=lambda:self.adjust(1),width=4)
        self.plus.pack(side="left",padx=3)
        self.savebutton=ttk.Button(actions,text="Save item",style="Accent.TButton",command=self.save)
        self.savebutton.pack(side="left",padx=3)
        tools=ttk.Frame(body)
        tools.pack(fill="x",pady=(10,5))
        ttk.Label(tools,text="Inventory").pack(side="left")
        ttk.Entry(tools,textvariable=self.query,width=23).pack(side="left",padx=10)
        ttk.Button(tools,text="Export CSV",command=self.export).pack(side="right")
        ttk.Button(tools,text="Delete item",command=self.delete).pack(side="right",padx=6)
        ttk.Button(tools,text="New item",command=self.new).pack(side="right",padx=6)
        table=ttk.Frame(body)
        table.pack(fill="both",expand=True)
        cols=("code","name","brand","quantity","location","price")
        self.tree=ttk.Treeview(table,columns=cols,show="headings",selectmode="browse")
        for c,title,width in zip(cols,("Barcode","Description","Brand","Qty","Location","Unit £"),(135,265,125,55,130,80)):
            self.tree.heading(c,text=title)
            self.tree.column(c,width=width,minwidth=45,anchor="e" if c in ("quantity","price") else "w",stretch=c in ("name","location"))
        scroll=ttk.Scrollbar(table,orient="vertical",command=self.tree.yview)
        self.tree.configure(yscrollcommand=scroll.set)
        self.tree.pack(side="left",fill="both",expand=True)
        scroll.pack(side="right",fill="y")
        self.tree.bind("<Double-1>",lambda _:self.select_row())
        self.tree.bind("<Return>",lambda _:self.select_row())
        bottom=ttk.Frame(body)
        bottom.pack(fill="x",pady=(6,0))
        ttk.Label(bottom,textvariable=self.status,wraplength=850).pack(side="left")
        self.busy_controls=[self.entry,self.scanbutton,self.lookupbutton,self.provider_box,self.savebutton,self.plus,self.minus,*self.fields]

    def snapshot(self):
        return tuple(v.get() for v in self.vars.values())

    def discard_ok(self):
        return self.baseline == self.snapshot() or messagebox.askyesno("Unsaved details","Discard unsaved item details?")

    def set_code(self,code):
        self.loading=True
        try:self.code.set(code)
        finally:self.loading=False

    def on_code(self,*_):
        if self.pending:
            self.root.after_cancel(self.pending)
            self.pending=None
        if self.loading or self.busy:return
        self.pending=self.root.after(550,self.auto_lookup)

    def auto_lookup(self):
        self.pending=None
        if self.root.focus_get()==self.entry and core.valid_gtin(self.code.get()) and self.code.get()!=self.loaded:
            self.load_code()

    def block(self,on):
        self.busy=on
        for w in self.busy_controls:
            w.state(["disabled"] if on else ["!disabled"])
        if not on:self.provider_box.configure(state="readonly")

    def run(self,fn,callback):
        self.block(True)
        def worker():
            try:self.jobs.put((callback,fn(),None))
            except Exception as exc:self.jobs.put((callback,None,str(exc)))
        threading.Thread(target=worker,daemon=True).start()

    def poll(self):
        try:
            while True:
                cb,data,error=self.jobs.get_nowait()
                self.block(False)
                cb(data,error)
        except queue.Empty:pass
        self.root.after(100,self.poll)

    def start_scan(self):
        if self.busy or not self.discard_ok():return
        self.status.set("Scanning… present the barcode.")
        self.run(core.scan,self.scan_done)

    def scan_done(self,code,error):
        if error:self.status.set(error);return
        self.set_code(code)
        self.load_code(force=True)
        try:subprocess.Popen(["paplay","/usr/share/sounds/freedesktop/stereo/complete.oga"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        except OSError:pass

    def show_item(self,code,item=None):
        self.loaded=code
        self.set_code(code)
        item=item or {}
        for k,v in self.vars.items():
            default="0" if k=="quantity" else "Manual" if k=="source" else ""
            v.set(core.pence_to_price(item.get("price_pence")) if k=="price" else item.get(k,default))
        self.baseline=self.snapshot()
        self.entry.selection_range(0,"end")

    def load_code(self,force=False):
        if self.busy:return
        try:code=core.clean_code(self.code.get())
        except ValueError as e:self.status.set(str(e));return
        if not force and not self.discard_ok():
            self.set_code(self.loaded or "")
            return
        item=self.db.get(code)
        self.show_item(code,item)
        if item:
            self.status.set("Saved item loaded. Adjust quantity or details and save.")
            return
        provider=self.provider.get()
        if provider=="Offline" or not core.valid_gtin(code):
            self.status.set("New item — enter details and save.")
            return
        self.status.set("Looking up unknown barcode via "+provider+"…")
        self.run(lambda:core.lookup(code,provider),self.lookup_done)

    def lookup_done(self,item,error):
        if error:self.status.set(error);return
        if not item:self.status.set("No online match. Enter details manually.");return
        for k,v in item.items():self.vars[k].set(v)
        self.status.set("Online match — check description, set quantity and save.")

    def adjust(self,delta):
        if self.busy:return
        try:self.vars["quantity"].set(str(max(0,int(self.vars["quantity"].get())+delta)))
        except ValueError:self.status.set("Quantity must be a whole number.")

    def save(self):
        if self.busy:return
        try:
            code=core.clean_code(self.code.get())
            if code!=self.loaded:
                self.status.set("Look up the new barcode before saving its details.")
                return
            v={k:x.get() for k,x in self.vars.items()}
            item=self.db.save(code,**v)
            self.show_item(code,item)
            self.refresh()
            self.status.set("Saved locally: "+item["name"])
            self.entry.focus_set()
            self.entry.selection_range(0,"end")
        except (ValueError,OverflowError) as exc:self.status.set(str(exc))

    def refresh(self):
        self.tree.delete(*self.tree.get_children())
        self.rows=self.db.list(self.query.get())
        for i,r in enumerate(self.rows):
            self.tree.insert("","end",iid=str(i),values=(r["code"],r["name"],r["brand"],r["quantity"],r["location"],core.pence_to_price(r["price_pence"])))

    def select_row(self):
        if self.busy:return
        s=self.tree.selection()
        if not s or not self.discard_ok():return
        r=self.rows[int(s[0])]
        self.show_item(r["code"],r)
        self.status.set("Saved item loaded.")

    def new(self):
        if self.busy or not self.discard_ok():return
        self.show_item("")
        self.entry.focus_set()
        self.status.set("New item — scan or enter a code.")

    def delete(self):
        if self.busy or not self.loaded or not self.db.get(self.loaded):return
        if messagebox.askyesno("Delete item","Permanently delete this inventory record?"):
            self.db.delete(self.loaded)
            self.show_item("")
            self.refresh()
            self.status.set("Item deleted.")

    def export(self):
        path=filedialog.asksaveasfilename(defaultextension=".csv",filetypes=[("CSV","*.csv")],initialfile="stockbook.csv")
        if path:
            try:self.db.export(path);self.status.set("Inventory exported to "+path)
            except OSError as e:self.status.set(str(e))

    def close(self):
        if self.busy:
            self.status.set("Please wait for the current scan or lookup to finish.")
            return
        if self.discard_ok():
            self.db.close()
            self.root.destroy()

if __name__=="__main__":
    root=tk.Tk()
    app=StockBook(root)
    root.mainloop()
