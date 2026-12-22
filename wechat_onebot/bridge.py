import asyncio
import logging
import time
from pathlib import Path
from uuid import uuid4

from .backend import WeChatBackend
from .guard import GuardEvaluator
from .policy import AccessPolicy, decide_access
from .store import BridgeStore
from .onebot_ws import ReverseWSClient
from .protocol import (image_path, inbound, message_kind, outbound, owner, raw_message,
                       segment, segments, timestamp, user)

log = logging.getLogger(__name__)

FALLBACK_ACTIONS = {
    "send_like", "set_friend_add_request", "set_group_add_request",
    "set_msg_emoji_like", "set_essence_msg", "delete_essence_msg",
    "send_poke", "group_poke", "friend_poke", "set_input_status",
    "_send_group_notice", "_set_model_show", "_mark_all_as_read",
    "mark_msg_as_read", "mark_private_msg_as_read", "mark_group_msg_as_read",
    "set_qq_profile",
}
FORWARD_CACHE_TTL = 3600
FORWARD_CACHE_MAX = 256


def identity(item):
    return (item.get("ownUsername") or item.get("userId") or item.get("wxId")
            or item.get("wxid") or item.get("username") or item.get("id"))


def nickname(item):
    return (item.get("nickname") or item.get("nickName") or item.get("name")
            or item.get("displayName") or identity(item) or "")


class Bridge:
    def __init__(self, config, backend: WeChatBackend, store: BridgeStore,
                 ws: ReverseWSClient, account=None, policy_getter=None, observer=None,
                 guard_rules_getter=None, guard_evaluator=None):
        self.cfg, self.backend, self.store, self.ws = config, backend, store, ws
        self.account = account or {}
        self.me = identity(self.account) or store.account
        self.rosters = {}
        self._recent_sent: list[tuple[float, str, str, str]] = []
        self._forwards: dict[str, tuple[float, list[dict]]] = {}
        self._policy_getter = policy_getter
        self._guard_rules_getter = guard_rules_getter
        self._guard_evaluator = guard_evaluator if guard_evaluator is not None else GuardEvaluator()
        self._observer = observer
        self._default_policy = AccessPolicy.from_legacy_allowed_threads(config.allowed_thread_set)

    def current_policy(self) -> AccessPolicy:
        if callable(self._policy_getter):
            return self._policy_getter()
        return self._default_policy

    def _emit_trace(self, **record):
        if callable(self._observer):
            try:
                self._observer(record)
            except Exception:
                log.debug("Observer callback failed", exc_info=True)

    def _thread_allowed(self, room: str) -> bool:
        allowed, _ = decide_access(self.current_policy(), room)
        return allowed

    def _require_allowed(self, room: str):
        allowed, reason = decide_access(self.current_policy(), room)
        if not allowed:
            log.warning("Blocking outbound action for thread %s (%s)", room, reason)
            self._emit_trace(direction="blocked", kind="policy", thread=room,
                             status="blocked", degraded=False,
                             summary=f"出站被拦截 ({reason})")
            raise PermissionError(f"thread {room} blocked by policy ({reason})")

    def _prune_recent_sent(self, now):
        self._recent_sent[:] = [entry for entry in self._recent_sent if now - entry[0] <= 60]

    def _consume_recent_sent(self, room, kind, body) -> bool:
        self._prune_recent_sent(time.monotonic())
        text = (body or "").strip() if kind == "text" else ""
        for index, entry in enumerate(self._recent_sent):
            if entry[1:] == (room, kind, text):
                self._recent_sent.pop(index)
                return True
        return False

    async def run(self):
        try:
            async with asyncio.TaskGroup() as tasks:
                tasks.create_task(self.ws.run(self.handle_action))
                tasks.create_task(self.listen())
        finally:
            await self.ws.close()

    async def listen(self):
        delay = self.cfg.reconnect_initial
        while True:
            try:
                async for event in self.backend.events():
                    delay = self.cfg.reconnect_initial
                    try:
                        await self.handle_event(event)
                    except Exception:
                        log.exception("Skipping failed SSE event")
            except Exception:
                log.exception("Event stream interrupted")
            await asyncio.sleep(delay)
            delay = min(delay * 2, self.cfg.reconnect_max)

    async def roster(self, room, refresh=False):
        if refresh or room not in self.rosters:
            members = await self.backend.members(room)
            self.rosters[room] = {identity(m): m for m in members}
        return self.rosters[room]

    async def translate(self, msg):
        room = msg["threadId"]
        member = None
        if room.endswith("@chatroom") and "ownerId" not in msg and "role" not in msg:
            try:
                member = (await self.roster(room)).get(msg.get("senderId"))
            except Exception:
                log.warning("Group member details unavailable")
        return await inbound(msg, self.store, self.backend, self.cfg.media_cache_dir, self.me, member)

    def _quoted_bot(self, quote, room: str) -> bool:
        if not quote:
            return False
        sender = quote.get("senderId")
        if sender:
            return sender in (self.me, self.store.account)
        if quote.get("direction") == "outgoing":
            return True
        # Some clients supply only a local message ID or a server ID.
        ref = quote.get("messageId") or quote.get("id")
        row = self.store.by_wx(ref) if ref else None
        if not row and quote.get("serverId"):
            row = self.store.by_server_id(quote["serverId"])
        return bool(row and row["thread_id"] == room
                    and row["sender_wx_id"] in (self.me, self.store.account))

    async def handle_event(self, event):
        kind = event.get("kind") or event.get("event") or event.get("type")
        if kind not in ("message.committed", "message.recalled"):
            log.debug("Ignoring event %s", kind)
            return
        data = event.get("data") or event
        room = data.get("threadId")
        if room and not self._thread_allowed(room):
            self._emit_trace(direction="blocked", kind="inbound", thread=room,
                             status="blocked", degraded=False,
                             summary="入站事件未在白名单，已忽略")
            return
        data = {**data, **(data.get("message") or {})}
        room = data.get("threadId")
        if room and not self._thread_allowed(room):
            self._emit_trace(direction="blocked", kind="inbound", thread=room,
                             status="blocked", degraded=False,
                             summary="入站事件未在白名单，已忽略")
            return
        mid = data.get("messageId") or data["id"]
        row = self.store.by_wx(mid)
        if kind == "message.recalled":
            if row and row["recalled"]:
                return
            room = room or (row and row["thread_id"])
            if not self._thread_allowed(room):
                return
            sender = data.get("senderId") or (row and row["sender_wx_id"])
            if not room:
                raise ValueError("missing recall thread")
            group = room.endswith("@chatroom") or bool(data.get("is_group") or (row and row["is_group"]))
            sender = sender or data.get("operatorId") or (None if group else room)
            if not sender:
                raise ValueError("missing recall sender")
            ob = self.store.remember(mid, room, sender, server_id=data.get("serverId"))
            notice = dict(time=timestamp(data.get("createdAt")), self_id=self.cfg.self_id,
                          post_type="notice", notice_type="group_recall" if group else "friend_recall",
                          user_id=user(self.store, sender, self.me), message_id=ob)
            if group:
                notice.update(group_id=self.store.entity("group", room),
                              operator_id=user(self.store, data.get("operatorId") or sender, self.me))
            await self.ws.send(notice)
            self.store.mark(ob, recall=True)
            return
        if row and (row["reported"] or row["recalled"]):
            return
        if data.get("serverId"):
            srv_row = self.store.by_server_id(str(data["serverId"]))
            if srv_row and (srv_row["reported"] or srv_row["recalled"]):
                room = room or srv_row["thread_id"]
                if not self._thread_allowed(room):
                    return
                body = data.get("body") or srv_row["preview"] or ""
                self._consume_recent_sent(room, message_kind(data), body)
                self.store.remember(mid, room, srv_row["sender_wx_id"] or self.me, body or "[image]",
                                    server_id=data["serverId"], reported=True)
                return
        filehelper_self = room == "filehelper" and self.cfg.allow_filehelper_self
        if not filehelper_self and data.get("direction") == "outgoing":
            return
        if not room or ("type" not in data and message_kind(data) not in ("text", "image")):
            data = {**data, **await self.backend.message(mid)}
            room = data.get("threadId")
            if not self._thread_allowed(room):
                return
            filehelper_self = room == "filehelper" and self.cfg.allow_filehelper_self
        if (data.get("direction") == "outgoing"
                or data.get("senderId") in (self.me, self.store.account)):
            if not filehelper_self:
                return
            body = data.get("body") or ""
            if self._consume_recent_sent(room, message_kind(data), body):
                self.store.remember(mid, room, self.me, body or "[image]",
                                    server_id=data.get("serverId"), reported=True)
                return
        if self._guard_rules_getter is not None:
            allowed, reason = self._guard_evaluator.evaluate(
                self._guard_rules_getter(), thread_id=room, is_group=room.endswith("@chatroom"),
                text=data.get("body") or "",
                mentioned_self=bool((data.get("mentions") or {}).get("self")),
                quoted_bot=self._quoted_bot(data.get("quote"), room),
            )
            if not allowed:
                self._emit_trace(direction="blocked", kind="guard", thread=room,
                                 status="blocked", degraded=False, summary=f"控流拦截 ({reason})")
                return
        result = await self.translate(dict(data, messageId=mid))
        if result:
            await self.ws.send(result)
            self.store.mark(result["message_id"])
            self._emit_trace(direction="inbound", kind=result["message_type"], thread=room,
                             status="ok", degraded=False,
                             summary=(result.get("raw_message") or "")[:140],
                             detail={"message_id": result["message_id"], "user_id": result["user_id"],
                                     "group_id": result.get("group_id")})

    def _stored_message(self, row):
        room, group = row["thread_id"], bool(row["is_group"])
        wx = row["sender_wx_id"] or room or self.me
        if room == "filehelper" and wx in (self.me, self.store.account):
            wx = room
        uid = user(self.store, wx, self.me)
        sender = dict(user_id=uid, nickname=self.store.entity_name("user", uid) or wx)
        if group:
            sender.update(card="", role="member")
        else:
            sender.update(sex="unknown", age=0)
        parts = [segment("text", text=row["preview"] or "")]
        ob = row["id"]
        result = dict(time=row["created_at"], self_id=self.cfg.self_id, post_type="message",
                      message_type="group" if group else "private",
                      sub_type="normal" if group else "friend", user_id=uid,
                      message_id=ob, real_id=ob, message_seq=ob, message=parts,
                      message_format="array", raw_message=raw_message(parts), font=0, sender=sender)
        if group:
            result["group_id"] = self.store.entity("group", room)
        return result

    def resolve(self, uid):
        return self.me if int(uid) == self.cfg.self_id else self.store.resolve("user", uid)

    async def send(self, action, p):
        group = action == "send_group_msg" or (action == "send_msg" and
                p.get("message_type", "group" if "group_id" in p else "private") == "group")
        room = self.store.resolve("group", p["group_id"]) if group else self.resolve(p["user_id"])
        self._require_allowed(room)
        items = outbound(p["message"], room, self.store, self.me,
                         str(p.get("auto_escape")).lower() in ("true", "1"))
        ids = []
        for item in items:
            # An SSE echo can arrive before the send request returns its message ID.
            now = time.monotonic()
            self._prune_recent_sent(now)
            kind = item["kind"]
            entry = (now, room, kind, (item.get("text") or "").strip() if kind == "text" else "")
            self._recent_sent.append(entry)
            try:
                if kind == "image":
                    path = await image_path(item.pop("file"), self.backend, self.cfg.media_cache_dir)
                    item["sourceId"] = await self.backend.upload(path)
                elif kind == "file":
                    name = item.pop("name", "") or None
                    path = await image_path(item.pop("file"), self.backend, self.cfg.media_cache_dir)
                    item["sourceId"] = await self.backend.upload(path, name) if name else await self.backend.upload(path)
                response = await self.backend.send(item)
            except (Exception, asyncio.CancelledError):
                self._recent_sent[:] = [sent for sent in self._recent_sent if sent is not entry]
                raise
            msg = response.get("message") or response
            sid = msg.get("serverId")
            mid = (msg.get("messageId") or msg.get("localMessageId") or msg.get("id")
                   or (f"srv:{sid}" if sid else None))
            if not mid:
                raise ValueError("send response missing message id")
            preview = item.get("text") or item.get("title") or f"[{kind}]"
            ids.append(self.store.remember(mid, room, self.me, preview,
                                           server_id=sid, reported=True))
        return dict(message_id=ids[0])

    def _prune_forwards(self):
        now = time.monotonic()
        expired = [k for k, (ts, _) in self._forwards.items() if now - ts > FORWARD_CACHE_TTL]
        for k in expired:
            self._forwards.pop(k, None)
        while len(self._forwards) > FORWARD_CACHE_MAX:
            self._forwards.pop(next(iter(self._forwards)))

    async def send_forward(self, action, p):
        group = action == "send_group_forward_msg" or (
            action == "send_forward_msg"
            and p.get("message_type", "group" if "group_id" in p else "private") == "group"
        )
        nodes = list(p.get("messages") or [])
        parts = []
        for node in nodes:
            content = (node.get("data") or {}).get("content")
            if isinstance(content, (list, dict, str)) and content:
                if parts:
                    parts.append(segment("text", text="\n"))
                parts.extend(segments(content))
        sent = await self.send("send_group_msg" if group else "send_private_msg",
                               dict(p, message=parts))
        fid = str(sent["message_id"])
        self._prune_forwards()
        self._forwards[fid] = (time.monotonic(), nodes)
        return dict(message_id=sent["message_id"], forward_id=fid)

    async def _history(self, room: str, count: int = 20):
        self._require_allowed(room)
        items = []
        fetcher = getattr(self.backend, "thread_messages", None)
        if callable(fetcher):
            try:
                raw_msgs = await fetcher(room, count)
                for msg in reversed(raw_msgs):
                    translated = await self.translate(dict(msg, messageId=msg.get("messageId") or msg["id"]))
                    if translated:
                        translated["real_id"] = translated["message_id"]
                        items.append(translated)
                return dict(messages=items)
            except Exception:
                log.warning("Falling back to local SQLite history for %s", room)
        for row in self.store.recent_messages(room, count):
            items.append(self._stored_message(row))
        return dict(messages=items)

    async def _resolve_cached_media(self, source: str):
        path = await image_path(source, self.backend, self.cfg.media_cache_dir)
        if not path.exists():
            candidate = Path(self.cfg.media_cache_dir).resolve() / Path(source).name
            if candidate.exists():
                path = candidate
        if not path.exists():
            raise FileNotFoundError(f"media not found: {source}")
        path = path.resolve()
        return path, path.stat().st_size

    async def handle_action(self, action, params=None):
        t0 = time.perf_counter()
        clean_action = action.removesuffix("_async")
        p = params or {}
        try:
            data = await self.dispatch(clean_action, p)
            degraded = clean_action.startswith("set_group_") or clean_action in FALLBACK_ACTIONS
            self._emit_trace(
                direction="action",
                kind="degraded" if degraded else "action",
                action=clean_action,
                status="ok",
                degraded=degraded,
                latency_ms=round((time.perf_counter() - t0) * 1000, 1),
                summary=f"降级兜底 {clean_action}" if degraded else f"调用 {clean_action} 成功",
                detail={"params": {k: (f"<{len(str(v))} chars>" if len(str(v)) > 160 else v)
                                   for k, v in p.items()}},
            )
            return dict(status="ok", retcode=0, data=data)
        except Exception as exc:
            log.warning("Action %s failed (%s: %s)", action, type(exc).__name__, exc)
            self._emit_trace(
                direction="action",
                kind="error",
                action=clean_action,
                status="failed",
                degraded=False,
                latency_ms=round((time.perf_counter() - t0) * 1000, 1),
                summary=f"{clean_action} 失败: {type(exc).__name__}: {exc}",
            )
            return dict(status="failed", retcode=100, data=None, wording=type(exc).__name__)

    async def dispatch(self, action, p):
        fixed = {
            "get_login_info": dict(user_id=self.cfg.self_id, nickname=nickname(self.account) or self.me),
            "get_version_info": dict(app_name="NapCat.OneBot", app_version="1.0.0", protocol_version="v11"),
            "get_status": dict(online=True, good=True),
            "can_send_image": {"yes": True}, "can_send_record": {"yes": False},
            "get_group_at_all_remain": dict(can_at_all=True, remain_at_all_count_for_group=10,
                                            remain_at_all_count_for_uin=10),
            "get_essence_msg_list": [],
            "get_online_clients": {"clients": []},
            "get_cookies": {"cookies": ""},
            "get_csrf_token": {"token": 0},
            "get_credentials": {"cookies": "", "csrf_token": 0},
            "get_group_notice": [], "_get_group_notice": [],
            "get_group_root_files": {"files": [], "folders": []},
            "get_group_files_by_folder": {"files": [], "folders": []},
            "get_group_file_system_info": {"file_count": 0, "limit_count": 100,
                                           "used_space": 0, "total_space": 0},
        }
        if action in fixed:
            return fixed[action]
        if action == "get_group_honor_info":
            return dict(group_id=int(p.get("group_id", 0)), current_talkative=None,
                        talkative_list=[], performer_list=[], legend_list=[],
                        strong_newbie_list=[], emotion_list=[])
        if action == "clean_cache":
            self._prune_forwards()
            self._forwards.clear()
            return {}
        if action.startswith("set_group_") or action in FALLBACK_ACTIONS:
            log.warning("Ignoring QQ action %s", action)
            return {}
        if action in ("send_private_msg", "send_group_msg", "send_msg"):
            return await self.send(action, p)
        if action in ("send_private_forward_msg", "send_group_forward_msg", "send_forward_msg"):
            return await self.send_forward(action, p)
        if action == "get_forward_msg":
            self._prune_forwards()
            fid = str(p.get("id") or p.get("message_id") or "")
            entry = self._forwards.get(fid)
            return dict(messages=list(entry[1]) if entry else [])
        if action in ("get_group_msg_history", "get_friend_msg_history"):
            count = int(p.get("count") or 20)
            room = (self.store.resolve("group", p["group_id"])
                    if action == "get_group_msg_history" else self.resolve(p["user_id"]))
            return await self._history(room, count)
        if action in ("get_image", "get_file"):
            src = str(p.get("file") or p.get("file_id") or "")
            path, size = await self._resolve_cached_media(src)
            if action == "get_image":
                return dict(file=str(path), url=path.as_uri(), file_name=path.name, size=size)
            return dict(file=str(path), url=path.as_uri(), file_name=path.name, file_size=size)
        if action in ("upload_group_file", "upload_private_file"):
            group = action == "upload_group_file"
            seg = segment("file", file=p["file"], name=p.get("name") or "")
            return await self.send("send_group_msg" if group else "send_private_msg",
                                   dict(p, message=[seg]))
        if action in ("get_msg", "delete_msg"):
            row = self.store.by_id(p["message_id"])
            if action == "delete_msg":
                self._require_allowed(row["thread_id"])
                sid = row["server_id"]
                if not sid:
                    msg = await self.backend.message(row["wx_msg_id"])
                    self._require_allowed(msg.get("threadId") or row["thread_id"])
                    sid = msg.get("serverId")
                    if sid:
                        self.store.remember(row["wx_msg_id"], row["thread_id"], row["sender_wx_id"],
                                            row["preview"], row["created_at"], server_id=sid)
                await self.backend.recall(row["wx_msg_id"], sid)
                return {}
            if row["wx_msg_id"].startswith("srv:"):
                return self._stored_message(row)
            try:
                msg = await self.backend.message(row["wx_msg_id"])
            except Exception:
                if row["preview"]:
                    return self._stored_message(row)
                raise
            result = await self.translate(dict(msg, messageId=row["wx_msg_id"]))
            if not result:
                raise ValueError("unsupported message")
            result["real_id"] = result["message_id"]
            return result
        if action in ("get_friend_list", "get_stranger_info"):
            target = self.resolve(p["user_id"]) if action == "get_stranger_info" else None
            friends = []
            for item in await self.backend.contacts():
                wx = identity(item)
                if not wx or wx.endswith("@chatroom"):
                    continue
                name = nickname(item)
                uid = user(self.store, wx, self.me, name)
                if wx == target:
                    return dict(user_id=uid, nickname=name, nick=name, qid="", sex="unknown", age=0)
                friends.append(dict(user_id=uid, nickname=name, remark=item.get("remark") or name))
            if target:
                return dict(user_id=int(p["user_id"]), nickname=target, nick=target,
                            qid="", sex="unknown", age=0)
            return friends
        if action in ("get_group_list", "get_group_info"):
            groups = []
            for item in await self.backend.groups():
                room = item.get("groupId") or item.get("threadId") or item.get("roomId") or identity(item)
                name = item.get("groupName") or nickname(item) or room
                gid = self.store.entity("group", room, name)
                group = dict(group_id=gid, group_name=name, group_memo="", group_create_time=0,
                             member_count=item.get("memberCount") or 0,
                             max_member_count=item.get("maxMemberCount") or 0)
                if action == "get_group_info" and gid == int(p["group_id"]):
                    return group
                groups.append(group)
            if action == "get_group_list":
                return groups
            raise LookupError("unknown group")
        if action in ("get_group_member_list", "get_group_member_info"):
            gid = int(p["group_id"])
            room = self.store.resolve("group", gid)
            members = []
            for wx, item in (await self.roster(room, True)).items():
                if not wx:
                    continue
                name = nickname(item)
                uid = user(self.store, wx, self.me, name)
                member = dict(group_id=gid, user_id=uid, nickname=name,
                              card=item.get("card") or item.get("roomNickname")
                              or item.get("displayName") or "",
                              role="owner" if owner(item, wx) else "member", sex="unknown",
                              age=0, area="", join_time=0, last_sent_time=0, level="",
                              unfriendly=False, title="", title_expire_time=0, card_changeable=False)
                if action == "get_group_member_info" and uid == int(p["user_id"]):
                    return member
                members.append(member)
            if action == "get_group_member_list":
                return members
            uid = int(p["user_id"])
            if uid == self.cfg.self_id:
                self_name = nickname(self.account) or self.me
                return dict(group_id=gid, user_id=uid, nickname=self_name, card="",
                            role="member", sex="unknown", age=0, area="", join_time=0,
                            last_sent_time=0, level="", unfriendly=False, title="",
                            title_expire_time=0, card_changeable=False)
            cached_name = self.store.entity_name("user", uid)
            if cached_name:
                return dict(group_id=gid, user_id=uid, nickname=cached_name, card="",
                            role="member", sex="unknown", age=0, area="", join_time=0,
                            last_sent_time=0, level="", unfriendly=False, title="",
                            title_expire_time=0, card_changeable=False)
            raise LookupError("unknown member")
        raise ValueError("unknown action")
