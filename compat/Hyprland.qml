pragma Singleton
// niri stand-in for Quickshell.Hyprland (MacShell port).
//
// MacShell was written against the `Hyprland` singleton of Quickshell's Hyprland module. This file has the same name and
// the parts of its API that MacShell uses, fed by `niri msg -j event-stream`:
//   toplevels.values   [{ address, title, activated, urgent, workspace{id,name}, monitor{id,name}, wayland, lastIpcObject }]
//   workspaces.values  [{ id, name, active, focused, monitor, toplevels.values }]
//   monitors.values    [{ id, name, focused, activeWorkspace, lastIpcObject }]
//   focusedMonitor, focusedWorkspace, monitorFor(screen), dispatch(luaOrLegacy), refreshToplevels/Monitors/Workspaces()
//   signal rawEvent({ name, data })   Hyprland socket2 event names, translated from niri's events
// Window addresses are niri window ids in hex; workspace ids are niri workspace indexes. dispatch() goes through the
// hyprctl shim next to this file (compat/hyprctl), which turns Hyprland dispatchers into `niri msg action`.

import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland

Singleton {
    id: root

    signal rawEvent(var event)

    property var toplevels: ({ values: [] })
    property var workspaces: ({ values: [] })
    property var monitors: ({ values: [] })
    property var focusedMonitor: null
    property var focusedWorkspace: null
    property var activeToplevel: null

    readonly property string shim: Qt.resolvedUrl("compat/hyprctl").toString().replace(/^file:\/\//, "")
    // niri's layout gaps, read from its config through the shim (used to estimate where tiled windows sit)
    property real gap: 16
    Process {
        running: true
        command: [root.shim, "getoption", "general:gaps_out"]
        stdout: StdioCollector { onStreamFinished: { var m = /int:\s*([\d.]+)/.exec(text); if (m) root.gap = Number(m[1]); } }
    }

    // raw niri state
    property var nWins: ({})        // id -> window
    property var nWs: ({})          // id -> workspace
    property var nOuts: ({})        // name -> output
    property var nLayouts: []       // keyboard layout names
    property int nLayoutIdx: 0
    property int focusedWinId: -1

    function hex(id) { return Number(id).toString(16); }
    function emit(name, data) { root.rawEvent({ name: name, data: data === undefined ? "" : String(data) }); }

    function monitorFor(screen) {
        if (!screen) return null;
        var ms = root.monitors.values;
        for (var i = 0; i < ms.length; i++) if (ms[i].name === screen.name) return ms[i];
        return null;
    }
    function dispatch(request) { Quickshell.execDetached([root.shim, "dispatch", String(request)]); }
    function refreshToplevels() { rebuildSoon.restart(); }
    function refreshMonitors() { if (!outProc.running) outProc.running = true; }
    function refreshWorkspaces() { rebuildSoon.restart(); }

    // ── rebuild the Hyprland-shaped objects from niri's state ──
    Timer { id: rebuildSoon; interval: 0; onTriggered: root.rebuild() }

    function wsObj(ws) { return ws ? { id: ws.idx, name: ws.name ? ws.name : String(ws.idx) } : { id: -1, name: "" }; }

    function geometry(wins) {
        var geo = {}, byWs = {}, k, i;
        for (k in wins) { var w = wins[k]; (byWs[w.workspace_id] = byWs[w.workspace_id] || []).push(w); }
        for (var wsid in byWs) {
            var ws = root.nWs[wsid], o = ws ? root.nOuts[ws.output] : null;
            var lg = (o && o.logical) ? o.logical : { x: 0, y: 0, width: 1920, height: 1080 };
            var cols = {}, list = byWs[wsid];
            for (i = 0; i < list.length; i++) {
                var win = list[i], L = win.layout || {};
                var sz = L.window_size || [lg.width / 2, lg.height / 2], off = L.window_offset_in_tile || [0, 0];
                if (win.is_floating) {
                    var p = L.tile_pos_in_workspace_view || [lg.width / 4, lg.height / 4];
                    geo[win.id] = [lg.x + p[0] + off[0], lg.y + p[1] + off[1], sz[0], sz[1]];
                } else {
                    var pos = L.pos_in_scrolling_layout || [1, 1];
                    (cols[pos[0]] = cols[pos[0]] || []).push({ ti: pos[1], w: win });
                }
            }
            var keys = Object.keys(cols).map(Number).sort(function (a, b) { return a - b; });
            var x = root.gap, starts = {}, activeCol = -1;
            for (i = 0; i < keys.length; i++) {
                var c = cols[keys[i]], cw = 0;
                for (var j = 0; j < c.length; j++) {
                    var ts = (c[j].w.layout || {}).tile_size || [0, 0];
                    if (ts[0] > cw) cw = ts[0];
                    if (ws && c[j].w.id === ws.active_window_id) activeCol = keys[i];
                }
                starts[keys[i]] = [x, cw];
                x += cw + root.gap;
            }
            var view = 0;
            if (activeCol >= 0 && starts[activeCol][0] + starts[activeCol][1] + root.gap > lg.width)
                view = starts[activeCol][0] + starts[activeCol][1] + root.gap - lg.width;
            for (i = 0; i < keys.length; i++) {
                var col = cols[keys[i]].sort(function (a, b) { return a.ti - b.ti; }), y = root.gap;
                for (var t = 0; t < col.length; t++) {
                    var L2 = col[t].w.layout || {}, ts2 = L2.tile_size || [0, 0], off2 = L2.window_offset_in_tile || [0, 0];
                    var sz2 = L2.window_size || ts2;
                    geo[col[t].w.id] = [lg.x + starts[keys[i]][0] - view + off2[0], lg.y + y + off2[1], sz2[0], sz2[1]];
                    y += ts2[1] + root.gap;
                }
            }
        }
        return geo;
    }

    // a niri window -> the Wayland toplevel handle (foreign-toplevel) MacShell's Dock and switcher use
    function matchToplevels(wins) {
        var tls = ToplevelManager.toplevels.values, used = [], res = {}, k, i;
        var ids = Object.keys(wins).sort(function (a, b) { return a - b; });
        for (var pass = 0; pass < 2; pass++) {
            for (k = 0; k < ids.length; k++) {
                var w = wins[ids[k]];
                if (res[w.id]) continue;
                for (i = 0; i < tls.length; i++) {
                    if (used.indexOf(i) >= 0 || tls[i].appId !== (w.app_id || "")) continue;
                    if (pass === 0 && tls[i].title !== (w.title || "")) continue;
                    res[w.id] = tls[i]; used.push(i); break;
                }
            }
        }
        return res;
    }

    function rebuild() {
        var outNames = Object.keys(root.nOuts).sort(), monId = {}, i, k;
        for (i = 0; i < outNames.length; i++) monId[outNames[i]] = i;

        // monitors
        var mons = [], fm = null;
        for (i = 0; i < outNames.length; i++) {
            var name = outNames[i], o = root.nOuts[name], lg = o.logical;
            if (!lg) continue;
            var mode = (o.modes && o.current_mode !== null && o.current_mode !== undefined) ? o.modes[o.current_mode] : { width: lg.width, height: lg.height, refresh_rate: 60000 };
            var actWs = null, foc = false;
            for (k in root.nWs) {
                var ws = root.nWs[k];
                if (ws.output !== name) continue;
                if (ws.is_active) actWs = ws;
                if (ws.is_focused) foc = true;
            }
            var ipc = { id: i, name: name, description: (o.make || "") + " " + (o.model || ""), make: o.make || "", model: o.model || "",
                        width: mode.width, height: mode.height, refreshRate: mode.refresh_rate / 1000, x: lg.x, y: lg.y, scale: lg.scale,
                        transform: 0, activeWorkspace: wsObj(actWs), specialWorkspace: { id: 0, name: "" }, reserved: [0, 0, 0, 0],
                        focused: foc, disabled: false };
            var m = { id: i, name: name, focused: foc, x: lg.x, y: lg.y, width: mode.width, height: mode.height, scale: lg.scale,
                      activeWorkspace: actWs ? wsObj(actWs) : null, lastIpcObject: ipc };
            mons.push(m);
            if (foc) fm = m;
        }

        // windows
        var geo = geometry(root.nWins), handles = matchToplevels(root.nWins), tops = [], perWs = {}, active = null;
        var wids = Object.keys(root.nWins).sort(function (a, b) { return a - b; });
        for (i = 0; i < wids.length; i++) {
            var w = root.nWins[wids[i]], wsp = root.nWs[w.workspace_id], g = geo[w.id] || [0, 0, 0, 0];
            var out = wsp ? root.nOuts[wsp.output] : null, olg = out && out.logical ? out.logical : { width: 0, height: 0 };
            var full = (olg.width > 0 && g[2] >= olg.width - 1 && g[3] >= olg.height - 1) ? 2 : 0;
            var mid = wsp && monId[wsp.output] !== undefined ? monId[wsp.output] : -1;
            var ipcW = { address: "0x" + hex(w.id), mapped: true, hidden: false, at: [Math.round(g[0]), Math.round(g[1])],
                         size: [Math.round(g[2]), Math.round(g[3])], workspace: wsObj(wsp), floating: !!w.is_floating, monitor: mid,
                         "class": w.app_id || "", title: w.title || "", initialClass: w.app_id || "", initialTitle: w.title || "",
                         pid: w.pid || -1, xwayland: false, pinned: false, fullscreen: full, fullscreenClient: full };
            var t = { address: hex(w.id), title: w.title || "", appId: w.app_id || "", activated: !!w.is_focused, urgent: !!w.is_urgent,
                      workspace: wsp ? wsObj(wsp) : null, monitor: mid >= 0 ? mons[mid] || null : null,
                      wayland: handles[w.id] || null, lastIpcObject: ipcW };
            tops.push(t);
            if (w.is_focused) active = t;
            if (w.workspace_id !== undefined && w.workspace_id !== null) (perWs[w.workspace_id] = perWs[w.workspace_id] || []).push(t);
        }

        // workspaces
        var wsl = [], fw = null;
        var wsKeys = Object.keys(root.nWs).sort(function (a, b) {
            var A = root.nWs[a], B = root.nWs[b];
            return A.output === B.output ? A.idx - B.idx : (A.output < B.output ? -1 : 1);
        });
        for (i = 0; i < wsKeys.length; i++) {
            var n = root.nWs[wsKeys[i]], mo = null;
            for (k = 0; k < mons.length; k++) if (mons[k].name === n.output) mo = mons[k];
            var wo = { id: n.idx, name: n.name ? n.name : String(n.idx), active: n.is_active, focused: n.is_focused, urgent: n.is_urgent,
                       monitor: mo, toplevels: { values: perWs[n.id] || [] },
                       lastIpcObject: { id: n.idx, name: n.name ? n.name : String(n.idx), monitor: n.output, windows: (perWs[n.id] || []).length } };
            wsl.push(wo);
            if (n.is_focused) fw = wo;
        }
        for (k = 0; k < mons.length; k++) {
            for (i = 0; i < wsl.length; i++) if (wsl[i].active && wsl[i].monitor && wsl[i].monitor.name === mons[k].name) mons[k].activeWorkspace = wsl[i];
        }

        root.monitors = { values: mons };
        root.workspaces = { values: wsl };
        root.toplevels = { values: tops };
        if (!sameMon(root.focusedMonitor, fm)) root.focusedMonitor = fm;
        if (!fw || !root.focusedWorkspace || root.focusedWorkspace.id !== fw.id || root.focusedWorkspace.name !== fw.name) root.focusedWorkspace = fw;
        root.activeToplevel = active;
    }
    function sameMon(a, b) { return (a === null && b === null) || (a !== null && b !== null && a.name === b.name && a.focused === b.focused); }

    // foreign-toplevel handles can appear after niri's window event: re-match them
    Connections {
        target: ToplevelManager.toplevels
        function onValuesChanged() { rebuildSoon.restart(); }
    }

    // ── outputs (niri sends no event for them: read at start, on workspace changes and on request) ──
    Process {
        id: outProc
        command: ["niri", "msg", "-j", "outputs"]
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    var o = JSON.parse(text), was = Object.keys(root.nOuts).sort().join(","), now = Object.keys(o).sort().join(",");
                    root.nOuts = o;
                    rebuildSoon.restart();
                    if (was !== "" && was !== now) {
                        var a = was.split(","), b = now.split(","), i;
                        for (i = 0; i < b.length; i++) if (a.indexOf(b[i]) < 0) { root.emit("monitoradded", b[i]); root.emit("monitoraddedv2", i + "," + b[i] + ","); }
                        for (i = 0; i < a.length; i++) if (b.indexOf(a[i]) < 0) { root.emit("monitorremoved", a[i]); root.emit("monitorremovedv2", i + "," + a[i] + ","); }
                    }
                } catch (e) { }
            }
        }
    }
    Timer { interval: 5000; running: true; repeat: true; onTriggered: root.refreshMonitors() }

    // ── the event stream ──
    Process {
        id: stream
        running: true
        command: ["niri", "msg", "-j", "event-stream"]
        stdout: SplitParser {
            onRead: line => {
                var ev;
                try { ev = JSON.parse(line); } catch (e) { return; }
                root.handle(ev);
            }
        }
        onExited: restartStream.restart()
    }
    Timer { id: restartStream; interval: 1000; onTriggered: stream.running = true }
    Component.onCompleted: refreshMonitors()

    function wsName(ws) { return ws ? (ws.name ? ws.name : String(ws.idx)) : ""; }
    function winFull(w) {
        var ws = root.nWs[w.workspace_id], o = ws ? root.nOuts[ws.output] : null, L = w.layout || {};
        if (!o || !o.logical || !L.window_size) return false;
        return L.window_size[0] >= o.logical.width - 1 && L.window_size[1] >= o.logical.height - 1;
    }

    function setWorkspaces(list) {
        var next = {}, i, k;
        for (i = 0; i < list.length; i++) next[list[i].id] = list[i];
        var had = Object.keys(root.nWs).length > 0;
        if (had) {
            for (k in next) if (!root.nWs[k]) root.emit("createworkspacev2", next[k].idx + "," + wsName(next[k]));
            for (k in root.nWs) if (!next[k]) root.emit("destroyworkspacev2", root.nWs[k].idx + "," + wsName(root.nWs[k]));
        }
        root.nWs = next;
        refreshMonitors();
    }

    function handle(ev) {
        var k = Object.keys(ev)[0], d = ev[k], w, old, i, nw;
        switch (k) {
        case "WorkspacesChanged":
            setWorkspaces(d.workspaces);
            root.emit("workspaces", "");
            break;
        case "WorkspaceActivated": {
            var ws = root.nWs[d.id];
            if (!ws) break;
            var prevOut = null;
            for (var key in root.nWs) {
                var x = root.nWs[key];
                if (x.is_focused) prevOut = x.output;
                if (x.output === ws.output) x.is_active = (x.id === d.id);
                if (d.focused) x.is_focused = (x.id === d.id);
            }
            rebuild();
            root.emit("workspace", wsName(ws));
            root.emit("workspacev2", ws.idx + "," + wsName(ws));
            if (d.focused && prevOut !== ws.output) {
                root.emit("focusedmon", ws.output + "," + wsName(ws));
                root.emit("focusedmonv2", ws.output + "," + ws.idx);
            }
            return;
        }
        case "WorkspaceActiveWindowChanged":
            if (root.nWs[d.workspace_id]) root.nWs[d.workspace_id].active_window_id = d.active_window_id;
            break;
        case "WorkspaceUrgencyChanged":
            if (root.nWs[d.id]) root.nWs[d.id].is_urgent = d.urgent;
            break;
        case "WindowsChanged": {
            nw = {};
            for (i = 0; i < d.windows.length; i++) nw[d.windows[i].id] = d.windows[i];
            var had = Object.keys(root.nWins).length > 0;
            old = root.nWins;
            root.nWins = nw;
            rebuild();
            if (had) {
                for (var a in nw) if (!old[a]) root.emit("openwindow", hex(a) + "," + wsName(root.nWs[nw[a].workspace_id]) + "," + (nw[a].app_id || "") + "," + (nw[a].title || ""));
                for (var b in old) if (!nw[b]) root.emit("closewindow", hex(b));
            }
            return;
        }
        case "WindowOpenedOrChanged": {
            w = d.window;
            old = root.nWins[w.id];
            nw = Object.assign({}, root.nWins);
            nw[w.id] = w;
            root.nWins = nw;
            if (w.is_focused) {
                for (var id in nw) if (Number(id) !== w.id && nw[id].is_focused) nw[id] = Object.assign({}, nw[id], { is_focused: false });
            }
            rebuild();
            var addr = hex(w.id), wn = wsName(root.nWs[w.workspace_id]);
            if (!old) {
                root.emit("openwindow", addr + "," + wn + "," + (w.app_id || "") + "," + (w.title || ""));
            } else {
                if (old.title !== w.title) { root.emit("windowtitle", addr); root.emit("windowtitlev2", addr + "," + (w.title || "")); }
                if (old.workspace_id !== w.workspace_id) {
                    var nws = root.nWs[w.workspace_id];
                    root.emit("movewindow", addr + "," + wn);
                    root.emit("movewindowv2", addr + "," + (nws ? nws.idx : -1) + "," + wn);
                }
                if (old.is_floating !== w.is_floating) root.emit("changefloatingmode", addr + "," + (w.is_floating ? 1 : 0));
                if (old.is_urgent !== w.is_urgent && w.is_urgent) root.emit("urgent", addr);
            }
            if (w.is_focused && root.focusedWinId !== w.id) {
                root.focusedWinId = w.id;
                root.emit("activewindow", (w.app_id || "") + "," + (w.title || ""));
                root.emit("activewindowv2", addr);
            }
            return;
        }
        case "WindowClosed": {
            if (!root.nWins[d.id]) break;
            nw = Object.assign({}, root.nWins);
            delete nw[d.id];
            root.nWins = nw;
            rebuild();
            root.emit("closewindow", hex(d.id));
            return;
        }
        case "WindowFocusChanged": {
            nw = Object.assign({}, root.nWins);
            for (var fid in nw) if (nw[fid].is_focused !== (Number(fid) === d.id)) nw[fid] = Object.assign({}, nw[fid], { is_focused: Number(fid) === d.id });
            root.nWins = nw;
            rebuild();
            root.focusedWinId = d.id === null ? -1 : d.id;
            w = d.id === null ? null : nw[d.id];
            root.emit("activewindow", w ? (w.app_id || "") + "," + (w.title || "") : ",");
            root.emit("activewindowv2", w ? hex(w.id) : "");
            return;
        }
        case "WindowUrgencyChanged":
            if (root.nWins[d.id]) { root.nWins[d.id].is_urgent = d.urgent; if (d.urgent) root.emit("urgent", hex(d.id)); }
            break;
        case "WindowLayoutsChanged": {
            nw = Object.assign({}, root.nWins);
            var fsChanged = false;
            for (i = 0; i < d.changes.length; i++) {
                var cid = d.changes[i][0];
                if (!nw[cid]) continue;
                var before = winFull(nw[cid]);
                nw[cid] = Object.assign({}, nw[cid], { layout: d.changes[i][1] });
                root.nWins = nw;
                if (winFull(nw[cid]) !== before) fsChanged = true;
            }
            root.nWins = nw;
            rebuild();
            if (fsChanged) root.emit("fullscreen", "1");
            return;
        }
        case "KeyboardLayoutsChanged":
            root.nLayouts = d.keyboard_layouts.names || [];
            root.nLayoutIdx = d.keyboard_layouts.current_idx || 0;
            root.emit("activelayout", "niri-keyboard," + (root.nLayouts[root.nLayoutIdx] || ""));
            return;
        case "KeyboardLayoutSwitched":
            root.nLayoutIdx = d.idx;
            root.emit("activelayout", "niri-keyboard," + (root.nLayouts[d.idx] || ""));
            return;
        case "ConfigLoaded":
            if (!d.failed) root.emit("configreloaded", "");
            return;
        case "CastsChanged":
            root.emit("screencast", ((d.casts || []).length > 0 ? "1" : "0") + ",0");
            return;
        default:
            return;
        }
        rebuildSoon.restart();
    }
}
