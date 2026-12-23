"""
Session context: rolling short-term memory for the assistant.
Lets you say "send it to her again" and have it resolve correctly.
Not persisted to disk by design (session-only) -- swap in a JSON
file read/write here later if you want persistence across restarts.
"""
from config import MAX_CONTEXT_HISTORY


class SessionContext:
    def __init__(self):
        self.history = []          # list of {"command": str, "result": dict}
        self.last_file = None
        self.last_contact = None
        self.last_topic = None

    def update(self, command: str, result: dict):
        self.history.append({"command": command, "result": result})
        if len(self.history) > MAX_CONTEXT_HISTORY:
            self.history.pop(0)

        # Pull out anything worth remembering from the result
        if isinstance(result, dict):
            if result.get("file_path"):
                self.last_file = result["file_path"]
            if result.get("contact"):
                self.last_contact = result["contact"]
            if result.get("topic"):
                self.last_topic = result["topic"]

    def as_prompt_block(self) -> str:
        """Formats context to inject into the planner prompt."""
        lines = ["Recent context:"]
        lines.append(f"- Last file created/used: {self.last_file or 'none'}")
        lines.append(f"- Last contact mentioned: {self.last_contact or 'none'}")
        lines.append(f"- Last topic discussed: {self.last_topic or 'none'}")
        if self.history:
            lines.append("- Recent actions:")
            for h in self.history[-3:]:
                lines.append(f"  * \"{h['command']}\"")
        return "\n".join(lines)

    def clear(self):
        self.history.clear()
        self.last_file = None
        self.last_contact = None
        self.last_topic = None
