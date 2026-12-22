"""Contacts, conversation history, app landmarks and scoped trust policies."""

from collections.abc import Iterable
from typing import TypeVar

from .journal import Journal, now_ms
from .models import (
    Contact,
    ConversationMessage,
    Direction,
    Landmark,
    Policy,
    PolicyMode,
    Row,
    ScopeType,
    TrustLevel,
)

T = TypeVar("T", bound=Row)


class MemoryStore(Journal):
    def _upsert(
        self, model: type[T], table: str, keys: dict[str, str], **fields: object
    ) -> T:
        # Identifiers are fixed by the methods below. All user values are bound.
        changes = {key: value for key, value in fields.items() if value is not None}
        changes["updated_at"] = now_ms()
        values = keys | changes
        assignments = ", ".join(f"{k}=excluded.{k}" for k in changes)
        return self._one(
            model,
            f"INSERT INTO {table} ({', '.join(values)}) "
            f"VALUES ({', '.join('?' for _ in values)}) "
            f"ON CONFLICT ({', '.join(keys)}) DO UPDATE SET {assignments} RETURNING *",
            *values.values(),
        )

    def get_contact(self, platform: str, handle: str) -> Contact | None:
        rows = self._rows(
            Contact,
            "SELECT * FROM contacts WHERE platform=? AND handle=?",
            platform,
            handle,
        )
        return rows[0] if rows else None

    def list_contacts(self) -> list[Contact]:
        return self._rows(Contact, "SELECT * FROM contacts ORDER BY platform, handle")

    def upsert_contact(
        self,
        platform: str,
        handle: str,
        display_name: str | None = None,
        notes: str | None = None,
        style_hint: str | None = None,
        trust_level: TrustLevel | None = None,
    ) -> Contact:
        return self._upsert(
            Contact,
            "contacts",
            {"platform": platform, "handle": handle},
            display_name=display_name,
            notes=notes,
            style_hint=style_hint,
            trust_level=trust_level,
        )

    def delete_contact(self, platform: str, handle: str) -> Contact:
        return self._one(
            Contact,
            "DELETE FROM contacts WHERE platform=? AND handle=? RETURNING *",
            platform,
            handle,
        )

    def log_message(
        self,
        platform: str,
        conversation_key: str,
        sender: str,
        direction: Direction,
        body: str,
        timestamp_ms: int,
    ) -> ConversationMessage:
        return self._one(
            ConversationMessage,
            """INSERT INTO conversation_log
                (platform, conversation_key, sender, direction, body, timestamp_ms)
                VALUES (?, ?, ?, ?, ?, ?) RETURNING *""",
            platform,
            conversation_key,
            sender,
            direction,
            body,
            timestamp_ms,
        )

    def record_incoming(
        self,
        platform: str,
        conversation_key: str,
        messages: Iterable[tuple[str, str, int]],
    ) -> int:
        """Count new messages, including when MessagingStyle replays old history."""
        with self._lock, self._db:
            return self._db.executemany(
                """INSERT INTO conversation_log
                    (platform, conversation_key, sender, direction, body, timestamp_ms)
                   SELECT ?1, ?2, ?3, 'inbound', ?4, ?5
                   WHERE NOT EXISTS (
                       SELECT 1 FROM conversation_log WHERE
                           platform=?1 AND conversation_key=?2 AND timestamp_ms=?5
                           AND direction='inbound' AND sender=?3 AND body=?4
                   )""",
                ((platform, conversation_key, *message) for message in messages),
            ).rowcount

    def recent_messages(
        self, platform: str, conversation_key: str, limit: int = 20
    ) -> list[ConversationMessage]:
        return self._rows(
            ConversationMessage,
            """SELECT * FROM conversation_log WHERE platform=? AND conversation_key=?
               ORDER BY timestamp_ms DESC, id DESC LIMIT ?""",
            platform,
            conversation_key,
            limit,
        )[::-1]

    def list_landmarks(self, package_name: str | None = None) -> list[Landmark]:
        return self._rows(
            Landmark,
            """SELECT * FROM app_landmarks WHERE ? IS NULL OR package_name=?
               ORDER BY package_name, name""",
            package_name,
            package_name,
        )

    def save_landmark(
        self,
        package_name: str,
        name: str,
        deep_link: str | None = None,
        hint: str | None = None,
    ) -> Landmark:
        return self._upsert(
            Landmark,
            "app_landmarks",
            {"package_name": package_name, "name": name},
            deep_link=deep_link,
            hint=hint,
        )

    def delete_landmark(self, package_name: str, name: str) -> Landmark:
        return self._one(
            Landmark,
            "DELETE FROM app_landmarks WHERE package_name=? AND name=? RETURNING *",
            package_name,
            name,
        )

    def list_policies(self) -> list[Policy]:
        return self._rows(Policy, "SELECT * FROM policies ORDER BY id")

    def set_policy(
        self,
        scope_type: ScopeType,
        scope_key: str,
        mode: PolicyMode,
        min_reply_delay_s: float | None = None,
        max_reply_delay_s: float | None = None,
        instructions: str | None = None,
    ) -> Policy:
        return self._upsert(
            Policy,
            "policies",
            {"scope_type": scope_type, "scope_key": scope_key},
            mode=mode,
            min_reply_delay_s=min_reply_delay_s,
            max_reply_delay_s=max_reply_delay_s,
            instructions=instructions,
        )

    def resolve_policy(self, package_name: str, handle: str) -> Policy:
        return self._one(
            Policy,
            """SELECT * FROM policies WHERE
                (scope_type='contact' AND scope_key=?) OR
                (scope_type='app' AND scope_key=?) OR
                (scope_type='global' AND scope_key='*')
               ORDER BY CASE scope_type WHEN 'contact' THEN 1
                         WHEN 'app' THEN 2 ELSE 3 END
               LIMIT 1""",
            f"{package_name}:{handle}",
            package_name,
        )

    def delete_policy(self, scope_type: ScopeType, scope_key: str) -> Policy:
        if scope_type == "global":
            raise ValueError("The default global policy is required")
        return self._one(
            Policy,
            "DELETE FROM policies WHERE scope_type=? AND scope_key=? RETURNING *",
            scope_type,
            scope_key,
        )
