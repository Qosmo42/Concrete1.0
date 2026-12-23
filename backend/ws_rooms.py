"""Real-time WebSocket room manager with SQLite persistence for PEC-SAARTHI."""

from __future__ import annotations

import asyncio
from datetime import datetime
from typing import Any

from fastapi import WebSocket

from ai_engine import explain_topic, solve_whiteboard
from database import (
    get_room_leaderboard,
    get_room_messages,
    get_room_shared_summary,
    save_room_message,
    upsert_room_score,
)


def _time_label() -> str:
    return datetime.now().strftime("%I:%M %p").lstrip("0")


def _normalize_subject_code(raw: str | None) -> str:
    cleaned = (raw or "PH-101").strip().upper()[:24]
    return cleaned or "PH-101"


class RoomState:
    def __init__(self, code: str, subject_code: str = "PH-101") -> None:
        self.code = code
        self.subject_code = _normalize_subject_code(subject_code)
        self.connections: dict[WebSocket, str] = {}
        self.member_meta: dict[WebSocket, dict[str, str]] = {}
        self.strokes: list[dict[str, Any]] = []
        # Hydrate persisted room state from SQLite on first access
        self.messages: list[dict[str, Any]] = get_room_messages(code, limit=50)
        self.leaderboard: dict[str, int] = {
            name: meta["score"] for name, meta in get_room_leaderboard(code).items()
        }
        self.shared_summary: dict[str, Any] | None = get_room_shared_summary(code)

    @property
    def members(self) -> list[str]:
        seen: set[str] = set()
        out: list[str] = []
        for name in self.connections.values():
            if name not in seen:
                seen.add(name)
                out.append(name)
        return out

    def sorted_leaderboard(self) -> list[dict[str, Any]]:
        rows = [{"name": name, "score": score} for name, score in self.leaderboard.items()]
        rows.sort(key=lambda r: r["score"], reverse=True)
        return rows


class RoomManager:
    """In-memory WebSocket coordinator backed by SQLite for restart resilience."""

    def __init__(self) -> None:
        self._rooms: dict[str, RoomState] = {}

    def get_or_create(self, room_code: str, subject_code: str = "PH-101") -> RoomState:
        code = (room_code or "PEC-0000").strip().upper()
        room = self._rooms.get(code)
        if room is None:
            room = RoomState(code=code, subject_code=_normalize_subject_code(subject_code))
            self._rooms[code] = room
        return room

    async def connect(
        self,
        websocket: WebSocket,
        room_code: str,
        user: str,
        subject_code: str = "PH-101",
        student_year: str = "1st Year",
        student_branch: str = "CSE",
    ) -> RoomState:
        await websocket.accept()
        room = self.get_or_create(room_code, subject_code)
        clean_user = (user or "Student").strip()[:40] or "Student"
        room.connections[websocket] = clean_user
        room.member_meta[websocket] = {
            "year": (student_year or "1st Year").strip()[:24] or "1st Year",
            "branch": (student_branch or "CSE").strip()[:32] or "CSE",
        }

        await self._safe_send(
            websocket,
            {
                "type": "room_state",
                "roomCode": room.code,
                "subjectCode": room.subject_code,
                "members": room.members,
                "strokes": room.strokes,
                "messages": room.messages,
                "leaderboard": room.sorted_leaderboard(),
                "shared_summary": room.shared_summary,
            },
        )

        await self.broadcast(
            room,
            {"type": "members", "members": room.members},
            exclude=websocket,
        )
        return room

    async def disconnect(self, websocket: WebSocket, room_code: str) -> None:
        code = (room_code or "").strip().upper()
        room = self._rooms.get(code)
        if not room:
            return
        room.connections.pop(websocket, None)
        room.member_meta.pop(websocket, None)
        if room.connections:
            await self.broadcast(room, {"type": "members", "members": room.members})

    async def _safe_send(self, ws: WebSocket, payload: dict[str, Any]) -> bool:
        try:
            await ws.send_json(payload)
            return True
        except Exception:
            return False

    async def broadcast(
        self,
        room: RoomState,
        payload: dict[str, Any],
        exclude: WebSocket | None = None,
    ) -> None:
        dead: list[WebSocket] = []
        for ws in list(room.connections.keys()):
            if ws is exclude:
                continue
            ok = await self._safe_send(ws, payload)
            if not ok:
                dead.append(ws)
        for ws in dead:
            room.connections.pop(ws, None)
            room.member_meta.pop(ws, None)

    async def handle_message(
        self,
        room: RoomState,
        sender_ws: WebSocket,
        data: dict[str, Any],
    ) -> None:
        msg_type = str(data.get("type") or "").strip().lower()
        sender_name = room.connections.get(sender_ws, "Student")

        if msg_type == "draw":
            stroke = data.get("stroke")
            if isinstance(stroke, dict):
                room.strokes.append(stroke)
                if len(room.strokes) > 600:
                    room.strokes = room.strokes[-600:]
                await self.broadcast(
                    room,
                    {"type": "draw", "stroke": stroke},
                    exclude=sender_ws,
                )
            return

        if msg_type == "undo_board":
            if room.strokes:
                room.strokes.pop()
            await self.broadcast(
                room,
                {"type": "strokes_sync", "strokes": room.strokes},
            )
            return

        if msg_type in ("clear_board", "clear"):
            room.strokes = []
            await self.broadcast(room, {"type": "strokes_sync", "strokes": []})
            return

        if msg_type == "whiteboard_solve":
            meta = room.member_meta.get(sender_ws, {})
            student_year = (
                str(data.get("studentYear") or data.get("student_year") or meta.get("year") or "1st Year").strip()
                or "1st Year"
            )
            student_branch = (
                str(data.get("studentBranch") or data.get("student_branch") or meta.get("branch") or "CSE").strip()
                or "CSE"
            )
            board_room_name = str(data.get("roomName") or data.get("room_name") or room.code)
            image_data_url = str(data.get("imageDataUrl") or data.get("image_data_url") or "")
            question = str(data.get("question") or "")
            board_res = await asyncio.to_thread(
                solve_whiteboard,
                room.subject_code,
                board_room_name,
                image_data_url,
                question,
                student_year=student_year,
                student_branch=student_branch,
            )
            ai_id = f"board-ai-{int(asyncio.get_running_loop().time() * 1000)}"
            ai_msg = {
                "id": ai_id,
                "sender": "@Saarthi",
                "role": "ai",
                "time": _time_label(),
                "text": str(board_res.get("reply") or "")[:650],
                "mode": board_res.get("mode", "fallback"),
            }
            room.messages.append(ai_msg)
            try:
                await asyncio.to_thread(
                    save_room_message,
                    room.code,
                    ai_id,
                    "@Saarthi",
                    ai_msg["text"],
                    True,
                    None,
                )
            except Exception:
                pass
            await self.broadcast(room, {"type": "ai_reply", "message": ai_msg})
            return

        if msg_type == "chat":
            text = str(data.get("text") or "").strip()
            if not text:
                return
            msg_id = str(data.get("id") or f"m-{int(asyncio.get_running_loop().time() * 1000)}")
            msg_sender = str(data.get("sender") or sender_name)
            msg_time = str(data.get("time") or _time_label())
            snapshot = data.get("boardSnapshot")
            msg_obj = {
                "id": msg_id,
                "sender": msg_sender,
                "role": "student",
                "time": msg_time,
                "text": text,
                "boardSnapshot": snapshot,
            }
            room.messages.append(msg_obj)
            if len(room.messages) > 200:
                room.messages = room.messages[-200:]

            try:
                await asyncio.to_thread(
                    save_room_message,
                    room.code,
                    msg_id,
                    msg_sender,
                    text,
                    False,
                    snapshot if isinstance(snapshot, str) else None,
                )
            except Exception:
                pass

            await self.broadcast(room, {"type": "chat", "message": msg_obj})

            if "@saarthi" in text.lower():
                cleaned = text.replace("@Saarthi", "").replace("@saarthi", "").strip() or room.subject_code
                meta = room.member_meta.get(sender_ws, {})
                student_year = (
                    str(
                        data.get("studentYear")
                        or data.get("student_year")
                        or meta.get("year")
                        or "1st Year"
                    ).strip()
                    or "1st Year"
                )
                student_branch = (
                    str(
                        data.get("studentBranch")
                        or data.get("student_branch")
                        or meta.get("branch")
                        or "CSE"
                    ).strip()
                    or "CSE"
                )
                ai_res = await asyncio.to_thread(
                    explain_topic,
                    room.subject_code,
                    cleaned,
                    cleaned,
                    student_year=student_year,
                    student_branch=student_branch,
                )
                if ai_res.get("responseType") == "chat" and ai_res.get("replyText"):
                    reply_text = str(ai_res["replyText"])
                else:
                    first_sec = (ai_res.get("sections") or [{}])[0]
                    formula_str = first_sec.get("formula") or ""
                    body_str = first_sec.get("body") or ai_res.get("summary") or ""
                    reply_text = f"{ai_res.get('title', cleaned)}: {body_str}"
                    if formula_str:
                        reply_text += f" | Formula: {formula_str}"

                ai_id = f"ai-{int(asyncio.get_running_loop().time() * 1000)}"
                ai_msg = {
                    "id": ai_id,
                    "sender": "@Saarthi",
                    "role": "ai",
                    "time": _time_label(),
                    "text": reply_text[:650],
                    "mode": ai_res.get("mode", "fallback"),
                }
                room.messages.append(ai_msg)
                try:
                    await asyncio.to_thread(
                        save_room_message,
                        room.code,
                        ai_id,
                        "@Saarthi",
                        ai_msg["text"],
                        True,
                        None,
                    )
                except Exception:
                    pass
                await self.broadcast(room, {"type": "ai_reply", "message": ai_msg})
            return

        if msg_type == "quiz_score":
            name = str(data.get("name") or sender_name).strip()[:40]
            try:
                score = int(data.get("score", 0))
            except (TypeError, ValueError):
                score = 0
            try:
                total = int(data.get("total", 5))
            except (TypeError, ValueError):
                total = 5
            safe_score = max(0, min(20, score))
            room.leaderboard[name] = safe_score
            try:
                await asyncio.to_thread(upsert_room_score, room.code, name, safe_score, total)
            except Exception:
                pass
            await self.broadcast(
                room,
                {"type": "leaderboard", "leaderboard": room.sorted_leaderboard()},
            )
            return

        if msg_type == "shared_summary":
            summary = data.get("summary")
            if isinstance(summary, dict):
                room.shared_summary = summary
                await self.broadcast(
                    room,
                    {"type": "shared_summary", "summary": summary},
                )
            return


room_manager = RoomManager()
