"""Passive MCP adapter. Device access and all persistent state live in the daemon."""

import json
from typing import Literal
from urllib.parse import quote

import httpx
from mcp.server.fastmcp import FastMCP
from mcp.types import ImageContent, TextContent


def create_server(
    daemon_url: str = "http://127.0.0.1:18780",
    host: str = "127.0.0.1",
    port: int = 18781,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
) -> FastMCP:
    server = FastMCP("phone-agent", host=host, port=port)

    async def call(
        method: str,
        path: str,
        *,
        params: dict[str, object] | None = None,
        timeout_s: float = 90.0,
        **body,
    ):
        async with httpx.AsyncClient(
            base_url=daemon_url,
            trust_env=False,
            transport=transport,
            timeout=timeout_s,
        ) as client:
            payload = {k: v for k, v in body.items() if v is not None}
            response = await client.request(
                method, "/api/" + path, params=params, json=payload or None
            )
        if response.is_error:
            raise ValueError(f"Daemon HTTP {response.status_code}: {response.text}")
        return response.json()

    async def request_json(
        method: str,
        path: str,
        *,
        params: dict[str, object] | None = None,
        timeout_s: float = 90.0,
        **body,
    ) -> str:
        return json.dumps(
            await call(method, path, params=params, timeout_s=timeout_s, **body),
            ensure_ascii=False,
        )

    @server.tool(structured_output=False)
    async def phone_status() -> str:
        """Inspect device connection, lease, takeover, model, watch and inbox."""
        return await request_json("GET", "status")

    @server.tool(structured_output=False)
    async def phone_observe(
        include_screenshot: bool = True, annotate_som: bool = True
    ) -> list[TextContent | ImageContent]:
        """Read the semantic tree and optionally a raw or numbered JPEG."""
        data = await call(
            "POST",
            "observe",
            include_screenshot=include_screenshot,
            annotate_som=annotate_som,
        )
        parts = [TextContent(type="text", text=data["tree_text"])]
        if include_screenshot:
            key = "som_base64" if annotate_som else "raw_base64"
            parts.append(
                ImageContent(type="image", data=data[key], mimeType="image/jpeg")
            )
        return parts

    @server.tool(structured_output=False)
    async def phone_act(
        action: Literal[
            "tap_node", "tap", "long_press", "swipe", "input_text", "global"
        ],
        node_id: int | None = None,
        x: int | None = None,
        y: int | None = None,
        end_x: int | None = None,
        end_y: int | None = None,
        text: str | None = None,
        clear: bool = False,
        submit: bool = False,
        global_action: Literal["back", "home", "recents", "notifications"]
        | None = None,
    ) -> str:
        """Perform one device action. Use x/y as the start of a swipe."""
        return await request_json(
            "POST",
            "act",
            source="mcp",
            action=action,
            node_id=node_id,
            x=x,
            y=y,
            end_x=end_x,
            end_y=end_y,
            text=text,
            clear=clear,
            submit=submit,
            global_action=global_action,
        )

    @server.tool(structured_output=False)
    async def phone_open_app(package_name: str, deep_link: str | None = None) -> str:
        """Open a launchable app or a deep link in the specified package."""
        return await request_json(
            "POST", "apps/launch", package_name=package_name, deep_link=deep_link
        )

    @server.tool(structured_output=False)
    async def phone_push_media(
        local_path: str, remote_dir: str = "/sdcard/Pictures/PhoneAgent"
    ) -> str:
        """Copy a local file to the phone and request a MediaStore scan."""
        return await request_json(
            "POST", "media/push", local_path=local_path, remote_dir=remote_dir
        )

    @server.tool(structured_output=False)
    async def phone_run_goal(
        goal: str,
        max_steps: int | None = None,
        wait: bool = True,
        timeout_s: float = 300.0,
    ) -> str:
        """Delegate a mission to DeepSeek V4.1 and return its result or run ID."""
        run = await call("POST", "runs", goal=goal, source="mcp", max_steps=max_steps)
        if not wait:
            return json.dumps(run, ensure_ascii=False)
        return await request_json(
            "GET",
            f"runs/{quote(run['id'], safe='')}/wait",
            params={"timeout_s": timeout_s},
            timeout_s=timeout_s + 15.0,
        )

    @server.tool(structured_output=False)
    async def phone_inbox(
        action: Literal["list", "approve", "reject"] = "list",
        approval_id: str | None = None,
        edited_text: str | None = None,
    ) -> str:
        """Review proposals, reject one, or execute an explicitly approved action."""
        if action == "list":
            return await request_json("GET", "approvals")
        if not approval_id or approval_id in {".", ".."}:
            raise ValueError("approval_id is required")
        path = f"approvals/{quote(approval_id, safe='')}/{action}"
        if action == "approve":
            return await request_json("POST", path, edited_text=edited_text)
        return await request_json("POST", path)

    @server.tool(structured_output=False)
    async def phone_memory(
        action: Literal[
            "list_contacts", "upsert_contact", "list_landmarks", "save_landmark"
        ],
        platform: str | None = None,
        handle: str | None = None,
        display_name: str | None = None,
        notes: str | None = None,
        style_hint: str | None = None,
        trust_level: Literal["vip", "normal", "restricted"] | None = None,
        package_name: str | None = None,
        landmark_name: str | None = None,
        deep_link: str | None = None,
        hint: str | None = None,
    ) -> str:
        """List or update local contact notes and app landmarks."""
        if action == "list_contacts":
            return await request_json("GET", "contacts")
        if action == "list_landmarks":
            return await request_json("GET", "landmarks")
        if action == "upsert_contact":
            return await request_json(
                "PUT",
                "contacts",
                platform=platform,
                handle=handle,
                display_name=display_name,
                notes=notes,
                style_hint=style_hint,
                trust_level=trust_level,
            )
        return await request_json(
            "PUT",
            "landmarks",
            package_name=package_name,
            name=landmark_name,
            deep_link=deep_link,
            hint=hint,
        )

    @server.tool(structured_output=False)
    async def phone_policy(
        action: Literal["list", "set"],
        scope_type: Literal["global", "app", "contact"] | None = None,
        scope_key: str | None = None,
        mode: Literal["observe_only", "draft_approval", "autonomous"] | None = None,
        min_reply_delay_s: float | None = None,
        max_reply_delay_s: float | None = None,
        instructions: str | None = None,
    ) -> str:
        """Read or set global, application or contact-specific policy."""
        if action == "list":
            return await request_json("GET", "policies")
        return await request_json(
            "PUT",
            "policies",
            scope_type=scope_type,
            scope_key=scope_key,
            mode=mode,
            min_reply_delay_s=min_reply_delay_s,
            max_reply_delay_s=max_reply_delay_s,
            instructions=instructions,
        )

    return server
