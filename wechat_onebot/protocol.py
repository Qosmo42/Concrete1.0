import asyncio
import base64
import json
import logging
import re
import time
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import url2pathname
from uuid import uuid4

log = logging.getLogger(__name__)

QQ_FACES = {
    "0": "[惊讶]", "1": "[撇嘴]", "2": "[色]", "4": "[得意]", "5": "[流泪]",
    "6": "[害羞]", "9": "[大哭]", "11": "[发怒]", "12": "[调皮]", "13": "[呲牙]",
    "14": "[微笑]", "15": "[难过]", "18": "[抓狂]", "19": "[吐]", "20": "[偷笑]",
    "21": "[可爱]", "27": "[流汗]", "28": "[憨笑]", "32": "[疑问]", "33": "[嘘]",
    "34": "[晕]", "38": "[敲打]", "39": "[再见]", "49": "[拥抱]", "63": "[玫瑰]",
    "66": "[爱心]", "76": "[赞]", "77": "[踩]", "78": "[握手]", "79": "[胜利]",
    "175": "[旺柴]", "176": "[小纠结]", "179": "[doge]", "182": "[笑哭]",
    "277": "[汪汪]", "287": "[玫瑰]", "319": "[比心]",
}


def _summarize_card_json(raw: str) -> str:
    try:
        obj = json.loads(raw) if isinstance(raw, str) else raw
    except Exception:
        return "[卡片消息]"
    if not isinstance(obj, dict):
        return "[卡片消息]"
    prompt = str(obj.get("prompt") or "").strip()
    meta = obj.get("meta") if isinstance(obj.get("meta"), dict) else {}
    title = desc = url = ""
    for val in meta.values():
        if not isinstance(val, dict):
            continue
        title = title or str(val.get("title") or "").strip()
        desc = desc or str(val.get("desc") or "").strip()
        url = url or str(val.get("jumpUrl") or val.get("qqdocurl") or val.get("url") or "").strip()
    parts = [p for p in (title or prompt, desc if desc and desc != title else "", url) if p]
    return " ".join(parts) if parts else "[卡片消息]"


def timestamp(value):
    if not value:
        return int(time.time())
    try:
        n = float(value)
        return int(n / 1000 if n >= 1e12 else n)
    except ValueError:
        return int(datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp())


def segment(kind, **data):
    return dict(type=kind, data=data)


def escape(value, param=False):
    s = str(value).replace("&", "&amp;").replace("[", "&#91;").replace("]", "&#93;")
    return s.replace(",", "&#44;") if param else s


def decode(s, param=False):
    if param:
        s = s.replace("&#44;", ",")
    return s.replace("&#91;", "[").replace("&#93;", "]").replace("&amp;", "&")


def raw_message(parts):
    result = []
    for part in parts:
        kind, data = part["type"], part["data"]
        if kind == "text":
            result.append(escape(data["text"]))
        else:
            args = "".join(f",{k}={escape(v, True)}" for k, v in data.items())
            result.append(f"[CQ:{kind}{args}]")
    return "".join(result)


def segments(value, literal=False):
    if isinstance(value, dict):
        return [value]
    if isinstance(value, list):
        return value
    if literal:
        return [segment("text", text=value)]
    parts = []
    pos = 0
    for match in re.finditer(r"\[CQ:(\w+)((?:,\w+=[^,\[\]]*)*)\]", value):
        if pos < match.start():
            parts.append(segment("text", text=decode(value[pos:match.start()])))
        args = {}
        for arg in match[2].split(",")[1:]:
            key, val = arg.split("=", 1)
            args[key] = decode(val, True)
        parts.append(dict(type=match[1], data=args))
        pos = match.end()
    if pos < len(value):
        parts.append(segment("text", text=decode(value[pos:])))
    return parts


async def cache(directory, blob, mime=""):
    mime = (mime or "").partition(";")[0].strip().lower()
    suffix = {"image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif",
              "image/webp": ".webp", "image/bmp": ".bmp"}.get(mime, ".bin")
    if mime in ("", "application/octet-stream"):
        if blob.startswith(b"\x89PNG\r\n\x1a\n"):
            suffix = ".png"
        elif blob.startswith(b"\xff\xd8\xff"):
            suffix = ".jpg"
        elif blob.startswith((b"GIF87a", b"GIF89a")):
            suffix = ".gif"
        elif blob.startswith(b"RIFF") and blob[8:12] == b"WEBP":
            suffix = ".webp"
        elif blob.startswith(b"BM"):
            suffix = ".bmp"
    path = Path(directory).resolve() / (uuid4().hex + suffix)
    path.parent.mkdir(parents=True, exist_ok=True)
    await asyncio.to_thread(path.write_bytes, blob)
    return path


async def image_path(source, backend, directory):
    if source.startswith("base64://"):
        return await cache(directory, base64.b64decode(source[9:], validate=True))
    if source.startswith(("http://", "https://")):
        return await cache(directory, *await backend.download(source))
    if source.startswith("file://"):
        uri = urlsplit(source)
        path = url2pathname(uri.path)
        if uri.netloc and uri.netloc != "localhost":
            path = "//" + uri.netloc + path
        return Path(re.sub(r"^/([A-Za-z]:/)", r"\1", path))
    return Path(source)


def user(store, wx, me, name=""):
    return store.self_id if wx in (me, store.account) else store.entity("user", wx, name)


def owner(info, wx):
    return bool(info.get("isOwner") or info.get("ownerId") == wx or info.get("role") == "owner")


def message_kind(msg):
    kind = str(msg.get("type", msg.get("kind"))).lower()
    if kind in ("3", "image"):
        return "image"
    if (kind in ("1", "text") or (kind == "49" and str(msg.get("appMessageType")) == "57")
            or (msg.get("quote") and msg.get("body"))):
        return "text"
    return kind


async def inbound(msg, store, backend, directory, me, member=None):
    kind = message_kind(msg)
    if kind not in ("text", "image"):
        log.warning("Skipping message type %s", kind)
        return None
    mid = msg.get("messageId") or msg["id"]
    room = msg["threadId"]
    group = room.endswith("@chatroom")
    wx = msg.get("senderId") or (me if msg.get("direction") == "outgoing" else room)
    info = member or {}
    name = msg.get("senderName") or info.get("nickname") or info.get("nickName") or ""
    if room == "filehelper" and wx in (me, store.account):
        name = "文件传输助手"
        uid = store.entity("user", room, name)
    else:
        uid = user(store, wx, me, name)
    sender = dict(user_id=uid, nickname=name or wx)
    if group:
        sender.update(card=msg.get("card") or info.get("card") or info.get("roomNickname")
                      or info.get("displayName") or "",
                      role="owner" if owner(info, wx) or owner(msg, wx) else "member")
    else:
        sender.update(sex="unknown", age=0)
    parts = []
    quote = msg.get("quote") or {}
    ref = quote.get("messageId") or quote.get("id")
    server_id = quote.get("serverId")
    if ref or server_id:
        row = None if ref else store.by_server_id(server_id)
        rid = row["id"] if row else store.remember(
            ref or f"srv:{server_id}", room, quote.get("senderId") or "",
            quote.get("embeddedText") or "", server_id=server_id)
        parts.append(segment("reply", id=str(rid)))
    mentions = msg.get("mentions") or {}
    if group:
        targets = [user(store, x, me) for x in mentions.get("userIds") or []]
        if mentions.get("self"):
            targets.append(store.self_id)
        if mentions.get("all"):
            targets.insert(0, "all")
        parts.extend(segment("at", qq=str(x)) for x in dict.fromkeys(targets))
    body = msg.get("body") or ""
    if kind == "image":
        uri = (await cache(directory, *await backend.image(mid))).as_uri()
        parts.append(segment("image", file=uri, url=uri))
    elif body:
        parts.append(segment("text", text=body))
    created = timestamp(msg.get("createdAt"))
    ob = store.remember(mid, room, wx, body, created, msg.get("serverId"))
    result = dict(time=created, self_id=store.self_id, post_type="message",
                  message_type="group" if group else "private", sub_type="normal" if group else "friend",
                  user_id=uid, message_id=ob, message_seq=ob, message=parts,
                  message_format="array", raw_message=raw_message(parts), font=0, sender=sender)
    if group:
        result["group_id"] = store.entity("group", room)
    return result


def outbound(value, room, store, me, literal=False):
    actions, text, users = [], [], []
    quote = None
    everyone = False

    def flush():
        nonlocal everyone
        if text or users or everyone:
            item = dict(kind="text", threadId=room, text="".join(text) or " ")
            if everyone or users:
                item["mentions"] = {"all": True} if everyone else {"userIds": list(dict.fromkeys(users))}
            actions.append(item)
            text.clear()
            users.clear()
            everyone = False

    for part in segments(value, literal):
        kind, data = part["type"], part.get("data") or {}
        if kind == "reply":
            row = store.by_id(data["id"])
            quote = {}
            if not row["wx_msg_id"].startswith("srv:"):
                quote["messageId"] = row["wx_msg_id"]
            if row["server_id"]:
                quote["serverId"] = row["server_id"]
        elif kind == "text":
            text.append(str(data.get("text", "")))
        elif kind == "at":
            qq = str(data.get("qq", ""))
            if not room.endswith("@chatroom"):
                text.append("@" + (store.entity_name("user", qq) or qq))
            elif qq == "all":
                everyone = True
            else:
                try:
                    users.append(me if qq == str(store.self_id) else store.resolve("user", qq))
                except (LookupError, ValueError, OverflowError):
                    text.append("@" + qq)
        elif kind == "image":
            flush()
            actions.append(dict(kind="image", threadId=room, file=data.get("file") or data["url"]))
        elif kind == "file":
            src = data.get("file") or data.get("url")
            if src:
                flush()
                actions.append(dict(kind="file", threadId=room, file=src,
                                    name=data.get("name") or data.get("file_name") or ""))
            else:
                text.append(f"[文件: {data.get('name') or data.get('file_name') or 'unknown'}]")
        elif kind == "share":
            url = str(data.get("url") or "").strip()
            title = str(data.get("title") or "").strip()
            desc = str(data.get("content") or data.get("description") or "").strip() or None
            thumb = str(data.get("image") or data.get("thumbnailUrl") or "").strip() or None
            if url and title:
                flush()
                actions.append(dict(kind="share", threadId=room, url=url, title=title,
                                    description=desc, thumbnailUrl=thumb))
            else:
                text.append(" ".join(x for x in (title, url) if x) or "[链接分享]")
        elif kind == "face":
            fid = str(data.get("id", ""))
            text.append(QQ_FACES.get(fid, f"[表情:{fid}]" if fid else "[表情]"))
        elif kind == "mface":
            url = data.get("url")
            if url:
                flush()
                actions.append(dict(kind="image", threadId=room, file=url))
            else:
                text.append(str(data.get("summary") or data.get("text") or "[动画表情]"))
        elif kind == "markdown":
            md = str(data.get("markdown") or data.get("content") or "")
            if md:
                text.append(md)
        elif kind == "json":
            text.append(_summarize_card_json(data.get("data", "")))
        elif kind == "xml":
            text.append("[卡片消息]")
        elif kind == "music":
            label = " - ".join(x for x in (str(data.get("title") or "").strip(),
                                           str(data.get("singer") or "").strip()) if x)
            url = str(data.get("url") or data.get("audio") or "").strip()
            text.append(" ".join(x for x in (f"[音乐] {label}" if label else "[音乐]", url) if x))
        elif kind == "contact":
            text.append(f"[名片: {data.get('id') or data.get('nickname') or ''}]")
        elif kind == "record":
            url = str(data.get("url") or "").strip()
            text.append(f"[语音] {url}" if url.startswith(("http://", "https://")) else "[语音]")
        elif kind == "video":
            url = str(data.get("url") or "").strip()
            text.append(f"[视频] {url}" if url.startswith(("http://", "https://")) else "[视频]")
        elif kind == "dice":
            val = data.get("result") or data.get("id") or ""
            text.append(f"[掷骰子:{val}]" if val else "[掷骰子]")
        elif kind == "rps":
            val = data.get("result") or data.get("id") or ""
            text.append(f"[猜拳:{val}]" if val else "[猜拳]")
        elif kind == "poke":
            log.warning("Degrading outbound poke segment in message chain")
        else:
            log.warning("Skipping segment %s", kind)
    flush()
    if not actions:
        if quote:
            actions.append(dict(kind="text", threadId=room, text=" "))
        else:
            raise ValueError("no supported content")
    if quote:
        actions[0]["quote"] = quote
    return actions
