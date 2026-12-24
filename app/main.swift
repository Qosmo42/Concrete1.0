import Cocoa
import WebKit

let url = URL(string: "http://127.0.0.1:\(ProcessInfo.processInfo.environment["SORNE_PORT"] ?? "8765")/")!

func alive() -> Bool {
    var ok = false; let sem = DispatchSemaphore(value: 0)
    var req = URLRequest(url: url); req.timeoutInterval = 2
    URLSession.shared.dataTask(with: req) { _, r, _ in ok = (r as? HTTPURLResponse)?.statusCode == 200; sem.signal() }.resume()
    _ = sem.wait(timeout: .now() + 3); return ok
}
var panelProc: Process?
/// Start the panel if it is not answering: the bundled self-contained panel when present, otherwise the launchd service of a source install.
func ensurePanel() {
    if alive() { return }
    if let res = Bundle.main.resourceURL {
        let exe = res.appendingPathComponent("panel/sorne-panel")
        if FileManager.default.isExecutableFile(atPath: exe.path) {
            let p = Process(); p.executableURL = exe; p.arguments = ["--serve"]
            p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
            try? p.run(); panelProc = p
            for _ in 0..<120 { if alive() { return }; Thread.sleep(forTimeInterval: 0.5) }
            return
        }
    }
    let p = Process(); p.launchPath = "/bin/launchctl"
    p.arguments = ["kickstart", "-k", "gui/\(getuid())/dev.sorne.panel"]; try? p.run(); p.waitUntilExit()
    for _ in 0..<30 { if alive() { return }; Thread.sleep(forTimeInterval: 1) }
}

class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKScriptMessageHandler {
    var win: NSWindow!; var web: WKWebView!
    func applicationDidFinishLaunching(_ n: Notification) {
        let cfg = WKWebViewConfiguration(); cfg.applicationNameForUserAgent = "SorneApp"
        cfg.userContentController.addUserScript(WKUserScript(source: "document.documentElement.classList.add('app');window.__SORNE_APP__=true;document.addEventListener('DOMContentLoaded',()=>document.body.classList.add('app'));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.userContentController.add(self, name: "pick")
        web = WKWebView(frame: .zero, configuration: cfg); web.uiDelegate = self
        web.setValue(false, forKey: "drawsBackground")
        win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1320, height: 820), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        win.title = "Sorne"; win.titlebarAppearsTransparent = true; win.titleVisibility = .hidden
        win.backgroundColor = NSColor(red: 0.05, green: 0.055, blue: 0.07, alpha: 1)
        win.appearance = NSAppearance(named: .darkAqua)
        win.contentView = web; win.center(); win.delegate = self; win.setFrameAutosaveName("main2")
        let menu = NSMenu(); let app = NSMenuItem(); menu.addItem(app); let am = NSMenu(); app.submenu = am
        am.addItem(withTitle: "Quit Sorne", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let ed = NSMenuItem(); menu.addItem(ed); let em = NSMenu(title: "Edit"); ed.submenu = em
        em.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        em.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        em.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        em.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        let vw = NSMenuItem(); menu.addItem(vw); let vm = NSMenu(title: "View"); vw.submenu = vm
        vm.addItem(withTitle: "Reload", action: #selector(reload), keyEquivalent: "r")
        NSApp.mainMenu = menu
        web.loadHTMLString("<body style='background:#0d0e11;color:#777;font:15px -apple-system'><p style='margin:40vh 0;text-align:center'>Starting panel…</p>", baseURL: nil)
        win.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
        DispatchQueue.global().async { ensurePanel(); DispatchQueue.main.async { self.web.load(URLRequest(url: url)) } }
    }
    /// Native folder picker, called from the web UI via webkit.messageHandlers.pick
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = false; p.allowsMultipleSelection = false; p.prompt = "Choose"
        p.beginSheetModal(for: win) { r in
            let path = (r == .OK ? p.url?.path : nil) ?? ""
            let esc = path.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
            self.web.evaluateJavaScript("window.onPicked && window.onPicked(\"\(esc)\")", completionHandler: nil)
        }
    }
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = message; a.runModal(); completionHandler()
    }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        completionHandler(a.runModal() == .alertFirstButtonReturn)
    }
    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = NSAlert(); a.messageText = prompt; let t = NSTextField(frame: NSRect(x: 0, y: 0, width: 300, height: 24)); t.stringValue = defaultText ?? ""
        a.accessoryView = t; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        completionHandler(a.runModal() == .alertFirstButtonReturn ? t.stringValue : nil)
    }
    func applicationWillTerminate(_ n: Notification) { panelProc?.terminate() }
    @objc func reload() { web.load(URLRequest(url: url)) }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows f: Bool) -> Bool { win.makeKeyAndOrderFront(nil); return true }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let u = a.request.url { NSWorkspace.shared.open(u) }; return nil
    }
}
let app = NSApplication.shared; let d = AppDelegate(); app.delegate = d; app.setActivationPolicy(.regular); app.run()
