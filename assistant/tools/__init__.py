"""Unified tool registry and Ollama schema definitions."""

from __future__ import annotations

import inspect
from typing import Any, Callable, Dict, List

from assistant.config import AppConfig
from assistant.tools import browser, comms, desktop_ui, dev_git, files, shell_sys


def _schema(
    name: str,
    description: str,
    properties: Dict[str, Any],
    required: List[str] | None = None,
) -> Dict[str, Any]:
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "properties": properties,
                "required": required or [],
            },
        },
    }


class ToolRegistry:
    """Holds all automation tools, their Ollama schemas, and async/sync dispatch."""

    def __init__(self, config: AppConfig):
        self.config = config
        self._handlers: Dict[str, Callable[..., Any]] = {}
        self._schemas: List[Dict[str, Any]] = []
        self._register_all()

    def _register(self, schema: Dict[str, Any], fn: Callable[..., Any]) -> None:
        name = schema["function"]["name"]
        self._schemas.append(schema)
        self._handlers[name] = fn

    def _register_all(self) -> None:
        # 1. File Management
        self._register(
            _schema(
                "list_directory",
                "List files and subfolders in a directory.",
                {"path": {"type": "string", "description": "Directory path (default '~')"}},
            ),
            files.list_directory,
        )
        self._register(
            _schema(
                "read_file",
                "Read text contents of a file.",
                {"path": {"type": "string", "description": "File path"}},
                ["path"],
            ),
            files.read_file,
        )
        self._register(
            _schema(
                "write_file",
                "Write or append text to a file.",
                {
                    "path": {"type": "string", "description": "Target file path"},
                    "content": {"type": "string", "description": "Text content to write"},
                    "append": {"type": "boolean", "description": "Append instead of overwrite"},
                },
                ["path", "content"],
            ),
            files.write_file,
        )
        self._register(
            _schema(
                "move_or_rename",
                "Move or rename a file or folder.",
                {
                    "source": {"type": "string"},
                    "destination": {"type": "string"},
                },
                ["source", "destination"],
            ),
            files.move_or_rename,
        )
        self._register(
            _schema(
                "copy_file",
                "Copy a file or folder to a destination.",
                {
                    "source": {"type": "string"},
                    "destination": {"type": "string"},
                },
                ["source", "destination"],
            ),
            files.copy_file,
        )
        self._register(
            _schema(
                "delete_file",
                "Delete a file or directory.",
                {"path": {"type": "string"}},
                ["path"],
            ),
            files.delete_file,
        )
        self._register(
            _schema(
                "search_files",
                "Recursively search for files matching a glob pattern like '*.pdf'.",
                {
                    "directory": {"type": "string"},
                    "pattern": {"type": "string"},
                },
                ["directory", "pattern"],
            ),
            files.search_files,
        )
        self._register(
            _schema(
                "organize_folder_by_type",
                "Batch-sort loose files in a folder into Documents, Images, Videos, Audio, Archives, Installers, Code, Other.",
                {
                    "directory": {"type": "string"},
                    "dry_run": {"type": "boolean", "description": "Preview changes without moving files"},
                },
                ["directory"],
            ),
            files.organize_folder_by_type,
        )

        # 2. Shell & System Maintenance
        self._register(
            _schema(
                "run_powershell",
                "Run a Windows PowerShell command or script.",
                {
                    "command": {"type": "string"},
                    "timeout_sec": {"type": "integer"},
                },
                ["command"],
            ),
            shell_sys.run_powershell,
        )
        self._register(
            _schema("get_system_status", "Get CPU, RAM, disk usage, and OS info.", {}),
            shell_sys.get_system_status,
        )
        self._register(
            _schema(
                "list_processes",
                "List running processes sorted by memory usage.",
                {"filter_name": {"type": "string"}, "limit": {"type": "integer"}},
            ),
            shell_sys.list_processes,
        )
        self._register(
            _schema(
                "kill_process",
                "Terminate a running process by PID.",
                {"pid": {"type": "integer"}},
                ["pid"],
            ),
            shell_sys.kill_process,
        )
        self._register(
            _schema(
                "schedule_windows_task",
                "Create a Windows Scheduled Task via schtasks.exe.",
                {
                    "task_name": {"type": "string"},
                    "command": {"type": "string"},
                    "schedule": {"type": "string", "description": "ONCE, DAILY, WEEKLY, MONTHLY, ONLOGON"},
                    "start_time": {"type": "string", "description": "HH:MM 24-hour format"},
                },
                ["task_name", "command"],
            ),
            shell_sys.schedule_windows_task,
        )

        # 3. Desktop UI & Apps
        self._register(
            _schema(
                "open_application",
                "Launch a Windows application, file, folder, or URL.",
                {"target": {"type": "string"}},
                ["target"],
            ),
            desktop_ui.open_application,
        )
        self._register(
            _schema("list_open_windows", "List titles of currently open desktop windows.", {}),
            desktop_ui.list_open_windows,
        )
        self._register(
            _schema(
                "focus_window",
                "Bring an open window matching a title substring to the foreground.",
                {"title_substring": {"type": "string"}},
                ["title_substring"],
            ),
            desktop_ui.focus_window,
        )
        self._register(
            _schema(
                "take_screenshot",
                "Capture a desktop screenshot and save it to disk.",
                {"save_path": {"type": "string"}},
            ),
            desktop_ui.take_screenshot,
        )
        self._register(
            _schema(
                "mouse_click",
                "Click the mouse at screen coordinates (x, y).",
                {
                    "x": {"type": "integer"},
                    "y": {"type": "integer"},
                    "button": {"type": "string"},
                    "clicks": {"type": "integer"},
                },
                ["x", "y"],
            ),
            desktop_ui.mouse_click,
        )
        self._register(
            _schema(
                "type_text",
                "Type text at the active cursor focus.",
                {
                    "text": {"type": "string"},
                    "press_enter": {"type": "boolean"},
                },
                ["text"],
            ),
            desktop_ui.type_text,
        )
        self._register(
            _schema(
                "press_hotkey",
                "Press a keyboard shortcut combination, e.g. ['ctrl', 'c'].",
                {"keys": {"type": "array", "items": {"type": "string"}}},
                ["keys"],
            ),
            desktop_ui.press_hotkey,
        )

        # 4. Browser & Web Automation
        self._register(
            _schema(
                "web_navigate_and_extract",
                "Open a URL in Chromium and extract its title, text, and top links.",
                {"url": {"type": "string"}},
                ["url"],
            ),
            lambda url: browser.web_navigate_and_extract(
                url,
                headless=self.config.browser.headless,
                timeout_ms=self.config.browser.timeout_ms,
            ),
        )
        self._register(
            _schema(
                "web_fill_and_submit",
                "Open a webpage, fill form fields by CSS selector, and optionally submit.",
                {
                    "url": {"type": "string"},
                    "fields": {"type": "object", "description": "Map of CSS selector -> value"},
                    "submit_selector": {"type": "string"},
                },
                ["url", "fields"],
            ),
            lambda url, fields, submit_selector=None: browser.web_fill_and_submit(
                url,
                fields=fields,
                submit_selector=submit_selector,
                headless=self.config.browser.headless,
                timeout_ms=self.config.browser.timeout_ms,
            ),
        )
        self._register(
            _schema(
                "web_screenshot",
                "Take a screenshot of a webpage.",
                {"url": {"type": "string"}, "save_path": {"type": "string"}},
                ["url"],
            ),
            lambda url, save_path="screenshots/webpage.png": browser.web_screenshot(
                url,
                save_path=save_path,
                timeout_ms=self.config.browser.timeout_ms,
            ),
        )

        # 5. Coding & Git
        self._register(
            _schema(
                "git_status_and_diff",
                "Check git status and optional diff in a repository.",
                {
                    "repo_path": {"type": "string"},
                    "include_diff": {"type": "boolean"},
                },
            ),
            dev_git.git_status_and_diff,
        )
        self._register(
            _schema(
                "git_commit_and_push",
                "Stage changes, commit with a message, and optionally push.",
                {
                    "repo_path": {"type": "string"},
                    "message": {"type": "string"},
                    "add_all": {"type": "boolean"},
                    "push": {"type": "boolean"},
                },
                ["message"],
            ),
            dev_git.git_commit_and_push,
        )
        self._register(
            _schema(
                "search_code_in_repo",
                "Search for text or symbols in a codebase.",
                {
                    "repo_path": {"type": "string"},
                    "query": {"type": "string"},
                    "file_glob": {"type": "string"},
                },
                ["query"],
            ),
            dev_git.search_code_in_repo,
        )
        self._register(
            _schema(
                "run_tests_or_linter",
                "Run tests, builds, or linters in a project directory.",
                {
                    "repo_path": {"type": "string"},
                    "command": {"type": "string"},
                },
                ["command"],
            ),
            dev_git.run_tests_or_linter,
        )

        # 6. Email & Messaging
        self._register(
            _schema(
                "read_recent_emails",
                "Read recent emails from the configured IMAP inbox.",
                {"limit": {"type": "integer"}, "folder": {"type": "string"}},
            ),
            lambda limit=5, folder="INBOX": comms.read_recent_emails(self.config.email, limit=limit, folder=folder),
        )
        self._register(
            _schema(
                "send_email",
                "Send an email via local SMTP configuration.",
                {
                    "to_address": {"type": "string"},
                    "subject": {"type": "string"},
                    "body": {"type": "string"},
                },
                ["to_address", "subject", "body"],
            ),
            lambda to_address, subject, body: comms.send_email(
                self.config.email, to_address=to_address, subject=subject, body=body
            ),
        )
        self._register(
            _schema(
                "send_windows_notification",
                "Show a Windows desktop notification.",
                {"title": {"type": "string"}, "message": {"type": "string"}},
                ["title", "message"],
            ),
            comms.send_windows_notification,
        )
        self._register(
            _schema(
                "send_webhook_message",
                "Send a message to a configured Slack/Discord/ntfy webhook.",
                {"message": {"type": "string"}, "webhook_url": {"type": "string"}},
                ["message"],
            ),
            lambda message, webhook_url="": comms.send_webhook_message(
                self.config.email, message=message, webhook_url=webhook_url
            ),
        )

    def get_ollama_tools(self) -> List[Dict[str, Any]]:
        return self._schemas

    async def execute(self, tool_name: str, args: Dict[str, Any]) -> str:
        fn = self._handlers.get(tool_name)
        if not fn:
            return f"Error: Unknown tool '{tool_name}'."
        try:
            result = fn(**args)
            if inspect.isawaitable(result):
                result = await result
            return str(result)
        except TypeError as exc:
            return f"Error calling '{tool_name}' with args {args}: {exc}"
        except Exception as exc:
            return f"Tool '{tool_name}' failed: {exc}"
