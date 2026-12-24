export const LAN_KIT_TREE = `phosphor-lan/
├── requirements.txt      # fastapi + uvicorn[standard]
├── server.py             # LAN WebSocket relay + UDP auto-discovery + file sharing
├── static/
│   └── index.html        # Single-file offline CRT chat client (inline CSS & JS)
└── README.md             # Windows 11 offline run & firewall notes`;

export const LAN_KIT_HOW_IT_WORKS = [
  {
    title: 'UDP Broadcast Discovery (Port 54321)',
    body: 'Every host running server.py periodically broadcasts a tiny JSON beacon over the local subnet (255.255.255.255:54321). Other machines running the app automatically record each other’s hostname, nickname, and local LAN IP without manual typing or any internet DNS.',
  },
  {
    title: 'Local HTTP & WebSocket Relay (Port 8000)',
    body: 'FastAPI serves static/index.html directly from disk on 0.0.0.0:8000 with zero external CDNs. Any device on the same Wi-Fi or hotspot—Windows, Linux, macOS, Android, or iOS—opens http://<host-ip>:8000 in a browser and upgrades to a real-time local WebSocket.',
  },
  {
    title: 'Zero-Internet Rooms, DMs & File Transfer',
    body: 'Messages, presence updates, and base64-encoded files (capped safely for RAM efficiency) travel strictly across the local router/hotspot interface. Nothing ever leaves the LAN or hits an external server.',
  },
];

export const LAN_KIT_REQUIREMENTS = `fastapi>=0.115.0
uvicorn[standard]>=0.30.0
`;

export const LAN_KIT_SERVER_PY = `"""
Phosphor LAN - Offline Local Wi-Fi / Hotspot Chat Server
Stack: Python + FastAPI + WebSockets + UDP Broadcast Discovery
Zero internet access, zero cloud servers, zero external CDNs.
"""

from __future__ import annotations

import asyncio
import json
import os
import socket
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Dict, Set

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

HTTP_PORT = int(os.environ.get("LAN_CHAT_PORT", "8000"))
UDP_PORT = int(os.environ.get("LAN_CHAT_UDP_PORT", "54321"))
PEER_TTL_SECONDS = 12
BEACON_INTERVAL_SECONDS = 3
MAX_FILE_BYTES = 5 * 1024 * 1024  # 5 MB in-memory cap

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
NODE_ID = str(uuid.uuid4())[:8]
HOSTNAME = socket.gethostname()


def get_local_ip() -> str:
    """Find the active LAN IP without sending any packet to the internet."""
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.connect(("10.255.255.255", 1))
        ip = sock.getsockname()[0]
        sock.close()
        return ip
    except OSError:
        return "127.0.0.1"


LOCAL_IP = get_local_ip()


class Hub:
    def __init__(self) -> None:
        self.clients: Dict[str, WebSocket] = {}
        self.users: Dict[str, dict] = {}
        self.lan_nodes: Dict[str, dict] = {}
        self.rooms: Set[str] = {"general", "hardware", "files"}

    def user_list(self) -> list[dict]:
        return list(self.users.values())

    def node_list(self) -> list[dict]:
        now = time.time()
        expired = [nid for nid, n in self.lan_nodes.items() if now - n["lastSeen"] > PEER_TTL_SECONDS]
        for nid in expired:
            del self.lan_nodes[nid]
        return list(self.lan_nodes.values())

    async def broadcast(self, payload: dict) -> None:
        dead: list[str] = []
        raw = json.dumps(payload)
        for uid, ws in list(self.clients.items()):
            try:
                await ws.send_text(raw)
            except Exception:
                dead.append(uid)
        for uid in dead:
            self.clients.pop(uid, None)
            self.users.pop(uid, None)

    async def send_to(self, uid: str, payload: dict) -> None:
        ws = self.clients.get(uid)
        if not ws:
            return
        try:
            await ws.send_text(json.dumps(payload))
        except Exception:
            self.clients.pop(uid, None)
            self.users.pop(uid, None)


hub = Hub()


async def udp_broadcaster() -> None:
    """Announce this LAN chat server over UDP broadcast."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
    sock.setblocking(False)
    try:
        while True:
            beacon = json.dumps({
                "service": "phosphor-lan",
                "id": NODE_ID,
                "host": HOSTNAME,
                "ip": get_local_ip(),
                "port": HTTP_PORT,
            }).encode("utf-8")
            try:
                sock.sendto(beacon, ("255.255.255.255", UDP_PORT))
            except OSError:
                pass
            await asyncio.sleep(BEACON_INTERVAL_SECONDS)
    finally:
        sock.close()


async def udp_listener() -> None:
    """Listen for other Phosphor LAN hosts on the same Wi-Fi/hotspot."""
    loop = asyncio.get_running_loop()
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        sock.bind(("", UDP_PORT))
    except OSError:
        sock.close()
        return
    sock.setblocking(False)

    try:
        while True:
            try:
                data, addr = await loop.run_in_executor(None, sock.recvfrom, 2048)
                info = json.loads(data.decode("utf-8", errors="ignore"))
                if info.get("service") == "phosphor-lan" and info.get("id") != NODE_ID:
                    nid = str(info["id"])
                    hub.lan_nodes[nid] = {
                        "id": nid,
                        "host": str(info.get("host", "node")),
                        "ip": str(info.get("ip", addr[0])),
                        "port": int(info.get("port", HTTP_PORT)),
                        "lastSeen": time.time(),
                    }
                    await hub.broadcast({"type": "nodes", "nodes": hub.node_list()})
            except Exception:
                await asyncio.sleep(0.25)
    finally:
        sock.close()


@asynccontextmanager
async def lifespan(_: FastAPI):
    b_task = asyncio.create_task(udp_broadcaster())
    l_task = asyncio.create_task(udp_listener())
    ip = get_local_ip()
    print("=" * 56)
    print("  PHOSPHOR LAN  |  100% OFFLINE LOCAL CHAT SERVER")
    print(f"  Host Node : {HOSTNAME} ({NODE_ID})")
    print(f"  This PC   : http://127.0.0.1:{HTTP_PORT}")
    print(f"  LAN / Mob : http://{ip}:{HTTP_PORT}")
    print(f"  UDP Beacon: 255.255.255.255:{UDP_PORT}")
    print("=" * 56)
    try:
        yield
    finally:
        b_task.cancel()
        l_task.cancel()


app = FastAPI(title="Phosphor LAN", lifespan=lifespan)

if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
async def index():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/info")
async def info():
    return JSONResponse({
        "nodeId": NODE_ID,
        "host": HOSTNAME,
        "ip": get_local_ip(),
        "port": HTTP_PORT,
        "udpPort": UDP_PORT,
        "rooms": sorted(hub.rooms),
        "users": hub.user_list(),
        "nodes": hub.node_list(),
    })


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await ws.accept()
    uid = str(uuid.uuid4())[:6].upper()
    client_ip = ws.client.host if ws.client else "local"
    user = {
        "id": uid,
        "nick": f"node-{uid[:4].lower()}",
        "ip": client_ip,
        "room": "general",
        "joinedAt": int(time.time() * 1000),
    }
    hub.clients[uid] = ws
    hub.users[uid] = user

    await hub.send_to(uid, {
        "type": "welcome",
        "you": user,
        "rooms": sorted(hub.rooms),
        "users": hub.user_list(),
        "nodes": hub.node_list(),
        "serverIp": get_local_ip(),
        "serverPort": HTTP_PORT,
    })
    await hub.broadcast({
        "type": "users",
        "users": hub.user_list(),
        "notice": f"{user['nick']} joined the LAN.",
    })

    try:
        while True:
            raw = await ws.receive_text()
            msg = json.loads(raw)
            kind = msg.get("type")

            if kind == "nick":
                clean = "".join(ch for ch in str(msg.get("nick", "")).strip() if ch.isalnum() or ch in "-_ ")[:20]
                if clean:
                    old = user["nick"]
                    user["nick"] = clean
                    await hub.broadcast({
                        "type": "users",
                        "users": hub.user_list(),
                        "notice": f"{old} is now known as {clean}.",
                    })

            elif kind == "chat":
                text = str(msg.get("text", "")).strip()
                if not text:
                    continue
                room = str(msg.get("room", "general")).lower().strip() or "general"
                target = msg.get("targetId")
                hub.rooms.add(room)
                payload = {
                    "type": "chat",
                    "id": str(uuid.uuid4())[:10],
                    "room": room,
                    "targetId": target,
                    "senderId": uid,
                    "senderNick": user["nick"],
                    "text": text[:4000],
                    "ts": int(time.time() * 1000),
                }
                if target:
                    await hub.send_to(uid, payload)
                    if target != uid:
                        await hub.send_to(str(target), payload)
                else:
                    await hub.broadcast(payload)

            elif kind == "file":
                data_url = str(msg.get("dataUrl", ""))
                name = os.path.basename(str(msg.get("name", "file.bin")))[:120]
                size = int(msg.get("size", 0))
                if not data_url.startswith("data:") or size > MAX_FILE_BYTES or len(data_url) > MAX_FILE_BYTES * 2:
                    await hub.send_to(uid, {"type": "error", "text": "File exceeds 5 MB offline limit."})
                    continue
                room = str(msg.get("room", "general")).lower().strip() or "general"
                target = msg.get("targetId")
                payload = {
                    "type": "file",
                    "id": str(uuid.uuid4())[:10],
                    "room": room,
                    "targetId": target,
                    "senderId": uid,
                    "senderNick": user["nick"],
                    "name": name,
                    "size": size,
                    "mime": str(msg.get("mime", "application/octet-stream")),
                    "dataUrl": data_url,
                    "ts": int(time.time() * 1000),
                }
                if target:
                    await hub.send_to(uid, payload)
                    if target != uid:
                        await hub.send_to(str(target), payload)
                else:
                    await hub.broadcast(payload)

    except WebSocketDisconnect:
        pass
    finally:
        hub.clients.pop(uid, None)
        left = hub.users.pop(uid, None)
        if left:
            await hub.broadcast({
                "type": "users",
                "users": hub.user_list(),
                "notice": f"{left['nick']} disconnected.",
            })


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=HTTP_PORT)
`;

export const LAN_KIT_INDEX_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Phosphor LAN — Offline CRT Chat</title>
<style>
  :root {
    --bg: #050a07; --panel: #0a120d; --border: rgba(74,246,134,.25);
    --text: #d8ffe6; --bright: #5cf897; --dim: #6ca681; --accent: #4af686; --ink: #041209;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; height: 100%; background: var(--bg); color: var(--text);
    font: 14px/1.45 ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace;
  }
  body::before {
    content: ""; position: fixed; inset: 0; pointer-events: none; z-index: 9;
    background: repeating-linear-gradient(to bottom, transparent 0 2px, rgba(0,0,0,.22) 3px 4px);
  }
  .shell { display: grid; grid-template-rows: 48px 1fr; height: 100vh; }
  header {
    display: flex; align-items: center; justify-content: space-between;
    padding: 0 16px; border-bottom: 1px solid var(--border); background: var(--panel);
  }
  .brand { color: var(--bright); font-weight: 700; letter-spacing: .04em; }
  .meta { color: var(--dim); font-size: 12px; }
  .main { display: grid; grid-template-columns: 240px 1fr; min-height: 0; }
  aside {
    border-right: 1px solid var(--border); background: var(--panel);
    padding: 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 18px;
  }
  .label { font-size: 11px; color: var(--dim); margin-bottom: 6px; text-transform: uppercase; letter-spacing: .08em; }
  .row { display: flex; gap: 6px; }
  input[type=text] {
    width: 100%; background: var(--bg); color: var(--text); border: 1px solid var(--border);
    padding: 7px 9px; font: inherit; outline: none;
  }
  input[type=text]:focus { border-color: var(--accent); }
  button {
    background: transparent; color: var(--bright); border: 1px solid var(--border);
    padding: 7px 10px; font: inherit; cursor: pointer; white-space: nowrap;
  }
  button:hover { border-color: var(--accent); }
  button.primary { background: var(--accent); color: var(--ink); border-color: var(--accent); font-weight: 700; }
  .item {
    display: flex; justify-content: space-between; width: 100%; text-align: left;
    border: 0; border-bottom: 1px solid rgba(74,246,134,.1); padding: 6px 4px; color: var(--text);
  }
  .item.active { color: var(--ink); background: var(--accent); font-weight: 700; }
  .chat { display: grid; grid-template-rows: 40px 1fr 56px; min-height: 0; }
  .chat-head {
    display: flex; align-items: center; justify-content: space-between;
    padding: 0 16px; border-bottom: 1px solid var(--border); color: var(--bright);
  }
  .log { overflow-y: auto; padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; }
  .line { word-break: break-word; }
  .ts { color: var(--dim); margin-right: 8px; font-variant-numeric: tabular-nums; }
  .nick { color: var(--bright); margin-right: 8px; font-weight: 700; }
  .sys { color: var(--dim); font-style: italic; }
  .file-box {
    display: inline-flex; align-items: center; gap: 10px; margin-top: 4px;
    padding: 6px 10px; border: 1px solid var(--border); background: var(--panel);
  }
  .file-box a { color: var(--bright); }
  form.composer {
    display: flex; align-items: center; gap: 8px; padding: 8px 14px;
    border-top: 1px solid var(--border); background: var(--panel);
  }
  @media (max-width: 720px) {
    .main { grid-template-columns: 1fr; }
    aside { display: none; }
  }
</style>
</head>
<body>
<div class="shell">
  <header>
    <div class="brand">Phosphor LAN</div>
    <div class="meta" id="status">Connecting...</div>
  </header>
  <div class="main">
    <aside>
      <div>
        <div class="label">Your Nickname</div>
        <div class="row">
          <input type="text" id="nickInput" maxlength="20" placeholder="nickname" />
          <button id="nickSave">Set</button>
        </div>
      </div>
      <div>
        <div class="label">Rooms</div>
        <div id="rooms"></div>
      </div>
      <div>
        <div class="label">Nearby Devices</div>
        <div id="peers"></div>
      </div>
      <div>
        <div class="label">Other LAN Hosts</div>
        <div id="nodes" class="meta">Scanning UDP...</div>
      </div>
    </aside>
    <section class="chat">
      <div class="chat-head">
        <span id="channelTitle">#general</span>
        <span class="meta" id="lanHint">Offline local socket</span>
      </div>
      <div class="log" id="log"></div>
      <form class="composer" id="form">
        <span style="color:var(--bright)">&gt;</span>
        <input type="text" id="msgInput" autocomplete="off" placeholder="Message local peers..." />
        <input type="file" id="fileInput" hidden />
        <button type="button" id="fileBtn">File</button>
        <button type="submit" class="primary">Send</button>
      </form>
    </section>
  </div>
</div>
<script>
(() => {
  const state = { me: null, users: [], rooms: ['general','hardware','files'], nodes: [], targetId: null, room: 'general', msgs: [] };
  const el = (id) => document.getElementById(id);
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(proto + '//' + location.host + '/ws');

  const fmtTime = (ts) => {
    const d = new Date(ts || Date.now());
    return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2,'0')).join(':');
  };
  const fmtBytes = (b) => b < 1024 ? b + ' B' : b < 1048576 ? (b/1024).toFixed(1) + ' KB' : (b/1048576).toFixed(2) + ' MB';

  function renderSide() {
    el('rooms').innerHTML = '';
    state.rooms.forEach(r => {
      const b = document.createElement('button');
      b.className = 'item' + (!state.targetId && state.room === r ? ' active' : '');
      b.textContent = '#' + r;
      b.onclick = () => { state.targetId = null; state.room = r; renderSide(); renderLog(); };
      el('rooms').appendChild(b);
    });
    el('peers').innerHTML = '';
    state.users.forEach(u => {
      const isMe = state.me && u.id === state.me.id;
      const b = document.createElement('button');
      b.className = 'item' + (state.targetId === u.id ? ' active' : '');
      b.textContent = u.nick + (isMe ? ' (you)' : '');
      if (!isMe) b.onclick = () => { state.targetId = u.id; renderSide(); renderLog(); };
      el('peers').appendChild(b);
    });
    el('nodes').textContent = state.nodes.length
      ? state.nodes.map(n => n.host + ' (' + n.ip + ':' + n.port + ')').join(', ')
      : 'Single host active';
    el('channelTitle').textContent = state.targetId
      ? 'DM · ' + ((state.users.find(u => u.id === state.targetId) || {}).nick || state.targetId)
      : '#' + state.room;
  }

  function renderLog() {
    const log = el('log');
    log.innerHTML = '';
    state.msgs.filter(m => {
      if (m.type === 'notice') return true;
      if (state.targetId) {
        return m.targetId && (m.senderId === state.targetId || m.targetId === state.targetId);
      }
      return !m.targetId && m.room === state.room;
    }).forEach(m => {
      const row = document.createElement('div');
      row.className = 'line';
      if (m.type === 'notice') {
        row.className += ' sys';
        row.textContent = '[' + fmtTime(m.ts) + '] ' + m.text;
      } else {
        const ts = document.createElement('span'); ts.className = 'ts'; ts.textContent = '[' + fmtTime(m.ts) + ']';
        const nk = document.createElement('span'); nk.className = 'nick'; nk.textContent = '<' + m.senderNick + '>';
        row.append(ts, nk);
        if (m.type === 'file') {
          const box = document.createElement('div'); box.className = 'file-box';
          const info = document.createElement('span'); info.textContent = m.name + ' (' + fmtBytes(m.size) + ')';
          const a = document.createElement('a'); a.href = m.dataUrl; a.download = m.name; a.textContent = 'Download';
          box.append(info, a); row.appendChild(box);
        } else {
          const tx = document.createElement('span'); tx.textContent = m.text; row.appendChild(tx);
        }
      }
      log.appendChild(row);
    });
    log.scrollTop = log.scrollHeight;
  }

  ws.onopen = () => { el('status').textContent = 'Connected locally · ' + location.host; };
  ws.onclose = () => { el('status').textContent = 'Disconnected'; };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === 'welcome') {
      state.me = m.you; state.users = m.users; state.rooms = m.rooms; state.nodes = m.nodes;
      el('nickInput').value = m.you.nick;
      el('lanHint').textContent = 'http://' + m.serverIp + ':' + m.serverPort;
      renderSide();
    } else if (m.type === 'users') {
      state.users = m.users;
      if (m.notice) state.msgs.push({ type: 'notice', text: m.notice, ts: Date.now() });
      renderSide(); renderLog();
    } else if (m.type === 'nodes') {
      state.nodes = m.nodes; renderSide();
    } else if (m.type === 'chat' || m.type === 'file') {
      state.msgs.push(m);
      if (m.room && !state.rooms.includes(m.room)) { state.rooms.push(m.room); renderSide(); }
      renderLog();
    } else if (m.type === 'error') {
      state.msgs.push({ type: 'notice', text: m.text, ts: Date.now() }); renderLog();
    }
  };

  el('nickSave').onclick = () => {
    const nick = el('nickInput').value.trim();
    if (nick) ws.send(JSON.stringify({ type: 'nick', nick }));
  };
  el('form').onsubmit = (e) => {
    e.preventDefault();
    const text = el('msgInput').value.trim();
    if (!text) return;
    ws.send(JSON.stringify({ type: 'chat', room: state.room, targetId: state.targetId, text }));
    el('msgInput').value = '';
  };
  el('fileBtn').onclick = () => el('fileInput').click();
  el('fileInput').onchange = () => {
    const f = el('fileInput').files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      ws.send(JSON.stringify({
        type: 'file', room: state.room, targetId: state.targetId,
        name: f.name, size: f.size, mime: f.type || 'application/octet-stream', dataUrl: reader.result
      }));
    };
    reader.readAsDataURL(f);
    el('fileInput').value = '';
  };
})();
</script>
</body>
</html>
`;

export const LAN_KIT_WINDOWS_STEPS = `# 1. Create the folder layout and place requirements.txt, server.py, and static/index.html
mkdir phosphor-lan\\static
cd phosphor-lan

# 2. Create a local virtual environment (no admin required)
python -m venv .venv
.venv\\Scripts\\activate

# 3. Install free open-source dependencies (once, or from offline .whl cache)
pip install -r requirements.txt

# 4. Allow local Wi-Fi / Hotspot access in Windows 11 Firewall (Run PowerShell as Admin once)
New-NetFirewallRule -DisplayName "Phosphor LAN TCP 8000" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8000 -Profile Private
New-NetFirewallRule -DisplayName "Phosphor LAN UDP 54321" -Direction Inbound -Action Allow -Protocol UDP -LocalPort 54321 -Profile Private

# 5. Start the offline chat server
python server.py

# 6. Connect phones (iOS / Android) or other laptops on the SAME Wi-Fi or Windows Mobile Hotspot
# Open the printed LAN URL (for example http://192.168.137.1:8000) in any browser.`;

export const LAN_KIT_README = `# Phosphor LAN — Offline Local Chat Kit

## Folder Structure
${LAN_KIT_TREE}

## How It Works
${LAN_KIT_HOW_IT_WORKS.map((item) => `- ${item.title}: ${item.body}`).join('\n')}

## Windows 11 Run Instructions
\`\`\`powershell
${LAN_KIT_WINDOWS_STEPS}
\`\`\`
`;

export const LAN_KIT_SWIFT_TREE = `phosphor-lan-swift/
├── Package.swift          # SwiftPM manifest (Vapor 4)
├── Sources/
│   └── App/
│       └── main.swift     # LAN WebSocket relay + /api/info + static client host
├── static/
│   └── index.html         # Same single-file offline chat client as Python LAN Kit
└── README.md              # Windows 11 Swift run & firewall notes`;

export const LAN_KIT_SWIFT_PACKAGE = `// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "PhosphorLanSwift",
    platforms: [
        .macOS(.v13)
    ],
    dependencies: [
        .package(url: "https://github.com/vapor/vapor.git", from: "4.100.0")
    ],
    targets: [
        .executableTarget(
            name: "App",
            dependencies: [
                .product(name: "Vapor", package: "vapor")
            ]
        )
    ]
)
`;

export const LAN_KIT_SWIFT_MAIN = `import Foundation
import Vapor

// Phosphor LAN — Offline Local Wi-Fi / Hotspot Chat Server (Swift + Vapor)
// Works on Windows 11, macOS, and Linux using the exact same JSON protocol
// and static/index.html client as the Python LAN Kit.

let httpPort = Int(Environment.get("LAN_CHAT_PORT") ?? "8000") ?? 8000
let localIp = Environment.get("LAN_CHAT_IP") ?? "<your-local-ip>"
let maxFileBytes = 5 * 1024 * 1024 // 5 MB in-memory cap
let nodeId = String(UUID().uuidString.prefix(8))
let hostName = ProcessInfo.processInfo.hostName

struct PeerUser: Content {
    var id: String
    var nick: String
    var ip: String
    var room: String
    var joinedAt: Int64
}

actor ChatHub {
    private var clients: [String: WebSocket] = [:]
    private var users: [String: PeerUser] = [:]
    private var rooms: Set<String> = ["general", "hardware", "files"]

    func sortedRooms() -> [String] {
        rooms.sorted()
    }

    func userList() -> [PeerUser] {
        Array(users.values)
    }

    func addRoom(_ room: String) {
        rooms.insert(room)
    }

    func join(_ user: PeerUser, ws: WebSocket) {
        clients[user.id] = ws
        users[user.id] = user
    }

    func leave(id: String) -> PeerUser? {
        clients.removeValue(forKey: id)
        return users.removeValue(forKey: id)
    }

    func updateNick(id: String, nick: String) -> String? {
        guard var existing = users[id] else { return nil }
        let old = existing.nick
        existing.nick = nick
        users[id] = existing
        return old
    }

    func sendJSON(_ object: [String: Any], to id: String) async {
        guard let ws = clients[id],
              let data = try? JSONSerialization.data(withJSONObject: object),
              let text = String(data: data, encoding: .utf8) else { return }
        try? await ws.send(text)
    }

    func broadcastJSON(_ object: [String: Any]) async {
        guard let data = try? JSONSerialization.data(withJSONObject: object),
              let text = String(data: data, encoding: .utf8) else { return }
        for (id, ws) in clients {
            do {
                try await ws.send(text)
            } catch {
                clients.removeValue(forKey: id)
                users.removeValue(forKey: id)
            }
        }
    }

    func serializeUsers() -> [[String: Any]] {
        users.values.map { u in
            [
                "id": u.id,
                "nick": u.nick,
                "ip": u.ip,
                "room": u.room,
                "joinedAt": u.joinedAt,
            ]
        }
    }
}

let hub = ChatHub()
let staticIndexPath = FileManager.default.currentDirectoryPath + "/static/index.html"

func runServer() throws {
    var env = try Environment.detect()
    try LoggingSystem.bootstrap(from: &env)
    let app = Application(env)
    defer { app.shutdown() }

    app.http.server.configuration.hostname = "0.0.0.0"
    app.http.server.configuration.port = httpPort
    app.routes.defaultMaxBodySize = "12mb"

    print("========================================================")
    print("  PHOSPHOR LAN  |  SWIFT OFFLINE LOCAL CHAT SERVER")
    print("  Host Node : \\(hostName) (\\(nodeId))")
    print("  This PC   : http://127.0.0.1:\\(httpPort)")
    print("  LAN / Mob : http://\\(localIp):\\(httpPort)")
    print("========================================================")

    app.get { req -> Response in
        if FileManager.default.fileExists(atPath: staticIndexPath) {
            return req.fileio.streamFile(at: staticIndexPath)
        }
        return Response(
            status: .notFound,
            body: .init(string: "Place static/index.html next to Package.swift and restart.")
        )
    }

    app.get("api", "info") { _ async -> Response in
        let rooms = await hub.sortedRooms()
        let users = await hub.serializeUsers()
        let payload: [String: Any] = [
            "nodeId": nodeId,
            "host": hostName,
            "ip": localIp,
            "port": httpPort,
            "engine": "swift-vapor",
            "rooms": rooms,
            "users": users,
            "nodes": [],
        ]
        let data = (try? JSONSerialization.data(withJSONObject: payload)) ?? Data("{}".utf8)
        return Response(
            status: .ok,
            headers: ["Content-Type": "application/json"],
            body: .init(data: data)
        )
    }

    app.webSocket("ws") { req, ws in
        let uid = String(UUID().uuidString.prefix(6)).uppercased()
        let clientIp = req.remoteAddress?.ipAddress ?? "local"
        let user = PeerUser(
            id: uid,
            nick: "node-\\(uid.prefix(4).lowercased())",
            ip: clientIp,
            room: "general",
            joinedAt: Int64(Date().timeIntervalSince1970 * 1000)
        )

        Task {
            await hub.join(user, ws: ws)
            let rooms = await hub.sortedRooms()
            let users = await hub.serializeUsers()
            await hub.sendJSON([
                "type": "welcome",
                "you": [
                    "id": user.id,
                    "nick": user.nick,
                    "ip": user.ip,
                    "room": user.room,
                    "joinedAt": user.joinedAt,
                ],
                "rooms": rooms,
                "users": users,
                "nodes": [],
                "serverIp": localIp,
                "serverPort": httpPort,
            ], to: uid)
            await hub.broadcastJSON([
                "type": "users",
                "users": users,
                "notice": "\\(user.nick) joined the LAN (Swift).",
            ])
        }

        ws.onText { _, raw in
            guard let data = raw.data(using: .utf8),
                  let msg = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                  let kind = msg["type"] as? String else { return }

            Task {
                if kind == "nick", let rawNick = msg["nick"] as? String {
                    let filtered = rawNick
                        .trimmingCharacters(in: .whitespacesAndNewlines)
                        .filter { $0.isLetter || $0.isNumber || "-_ ".contains($0) }
                    let clean = String(filtered.prefix(20))
                    if !clean.isEmpty, let old = await hub.updateNick(id: uid, nick: clean) {
                        let users = await hub.serializeUsers()
                        await hub.broadcastJSON([
                            "type": "users",
                            "users": users,
                            "notice": "\\(old) is now known as \\(clean).",
                        ])
                    }
                } else if kind == "chat", let rawText = msg["text"] as? String {
                    let text = rawText.trimmingCharacters(in: .whitespacesAndNewlines)
                    if text.isEmpty { return }
                    let room = ((msg["room"] as? String) ?? "general").lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
                    let safeRoom = room.isEmpty ? "general" : room
                    await hub.addRoom(safeRoom)
                    let target = msg["targetId"] as? String
                    let users = await hub.userList()
                    let senderNick = users.first(where: { $0.id == uid })?.nick ?? user.nick
                    var payload: [String: Any] = [
                        "type": "chat",
                        "id": String(UUID().uuidString.prefix(10)),
                        "room": safeRoom,
                        "senderId": uid,
                        "senderNick": senderNick,
                        "text": String(text.prefix(4000)),
                        "ts": Int64(Date().timeIntervalSince1970 * 1000),
                    ]
                    if let target, !target.isEmpty {
                        payload["targetId"] = target
                        await hub.sendJSON(payload, to: uid)
                        if target != uid {
                            await hub.sendJSON(payload, to: target)
                        }
                    } else {
                        await hub.broadcastJSON(payload)
                    }
                } else if kind == "file", let dataUrl = msg["dataUrl"] as? String {
                    let size = (msg["size"] as? Int) ?? 0
                    if !dataUrl.hasPrefix("data:") || size > maxFileBytes || dataUrl.count > maxFileBytes * 2 {
                        await hub.sendJSON(["type": "error", "text": "File exceeds 5 MB offline limit."], to: uid)
                        return
                    }
                    let room = ((msg["room"] as? String) ?? "general").lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
                    let safeRoom = room.isEmpty ? "general" : room
                    let rawName = (msg["name"] as? String) ?? "file.bin"
                    let fileName = String((rawName as NSString).lastPathComponent.prefix(120))
                    let mime = (msg["mime"] as? String) ?? "application/octet-stream"
                    let target = msg["targetId"] as? String
                    let users = await hub.userList()
                    let senderNick = users.first(where: { $0.id == uid })?.nick ?? user.nick
                    var payload: [String: Any] = [
                        "type": "file",
                        "id": String(UUID().uuidString.prefix(10)),
                        "room": safeRoom,
                        "senderId": uid,
                        "senderNick": senderNick,
                        "name": fileName,
                        "size": size,
                        "mime": mime,
                        "dataUrl": dataUrl,
                        "ts": Int64(Date().timeIntervalSince1970 * 1000),
                    ]
                    if let target, !target.isEmpty {
                        payload["targetId"] = target
                        await hub.sendJSON(payload, to: uid)
                        if target != uid {
                            await hub.sendJSON(payload, to: target)
                        }
                    } else {
                        await hub.broadcastJSON(payload)
                    }
                }
            }
        }

        ws.onClose.whenComplete { _ in
            Task {
                if let left = await hub.leave(id: uid) {
                    let users = await hub.serializeUsers()
                    await hub.broadcastJSON([
                        "type": "users",
                        "users": users,
                        "notice": "\\(left.nick) disconnected.",
                    ])
                }
            }
        }
    }

    try app.run()
}

try runServer()
`;

export const LAN_KIT_SWIFT_WINDOWS_STEPS = `# 1. Create the SwiftPM folder layout and place Package.swift, Sources\\App\\main.swift, and static\\index.html
mkdir phosphor-lan-swift\\Sources\\App
mkdir phosphor-lan-swift\\static
cd phosphor-lan-swift

# 2. Verify your Windows Swift toolchain
swift --version

# 3. Allow local Wi-Fi / Hotspot TCP port 8000 in Windows 11 Firewall (Run PowerShell as Admin once)
New-NetFirewallRule -DisplayName "Phosphor LAN TCP 8000" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8000 -Profile Private

# 4. Find your Dell's local hotspot/Wi-Fi IP (e.g., 192.168.137.1)
ipconfig

# 5. Build and run (first build fetches Vapor once; afterward runs 100% offline!)
$env:LAN_CHAT_IP="192.168.137.1"
swift run

# 6. Connect phones (iOS / Android) or other laptops on the SAME Wi-Fi or Windows Mobile Hotspot
# Open http://192.168.137.1:8000 in Safari or Chrome.`;

export const LAN_KIT_SWIFT_README = `# Phosphor LAN — Swift Offline LAN Server Kit

Drop-in Swift (Vapor 4) replacement for the Python LAN Kit server. Uses the exact same WebSocket JSON protocol and \`static/index.html\` client.

## Folder Structure
${LAN_KIT_SWIFT_TREE}

## Windows 11 Run Instructions
\`\`\`powershell
${LAN_KIT_SWIFT_WINDOWS_STEPS}
\`\`\`

## Note for iOS Safari
Plain \`http://<ip>:8000\` supports text chat and file sharing right away. Live mic/camera permissions on iPhone require HTTPS.
`;

