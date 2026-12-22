"""Composition root for the single device-owning process."""

import asyncio
import logging
from contextlib import AsyncExitStack

from websockets.exceptions import WebSocketException

from ..agent.kernel import AgentKernel
from ..config import Settings
from ..device.adb import AdbShell
from ..device.controller import PhoneController
from ..device.ws_client import PortalClient
from ..llm.deepseek import DeepSeekClient, ModelClient
from ..memory.models import Approval, RunSource, TaskRun
from ..memory.store import MemoryStore
from .arbiter import DeviceArbiter, LeaseUnavailable
from .errors import DeviceOffline
from .events import EventBus
from .missions import Missions
from .ownership import claim_device
from .watch import WatchDaemon

log = logging.getLogger(__name__)


class PhoneAgentRuntime:
    def __init__(
        self,
        settings: Settings,
        *,
        no_device: bool = False,
        phone: PhoneController | None = None,
        model: ModelClient | None = None,
    ):
        self.settings = settings
        self.no_device = no_device
        self.phone = phone
        self.model = model
        self.serial = settings.device_serial
        self.adb = phone.adb if phone else AdbShell(serial=settings.device_serial)
        self.store = MemoryStore(settings.data_dir)
        self.bus = EventBus()
        self.arbiter = DeviceArbiter(on_change=self.status_changed)
        self.missions = Missions(self.store, self.bus)
        self.watch = WatchDaemon(
            self.store,
            self.bus,
            self.submit,
            settings.watch_debounce_s,
            settings.watch_max_hold_s,
        )
        self.ping = None
        self.kernel: AgentKernel | None = None
        self._resources = AsyncExitStack()
        self._resources.callback(self.store.close)
        self._connection = AsyncExitStack()
        self._resources.push_async_callback(self._connection.aclose)
        self._watch_task: asyncio.Task | None = None

    @property
    def connected(self) -> bool:
        return self.ping is not None

    def require_phone(self) -> PhoneController:
        if not self.connected or self.phone is None:
            raise DeviceOffline("Portal is offline")
        return self.phone

    async def start(self):
        if self.no_device:
            return
        try:
            if self.phone is None:
                port = self.settings.portal_port
                self.serial = await self.adb.get_serial()
                self._connection.enter_context(claim_device(self.serial, port))
                self.adb = AdbShell(serial=self.serial)
                await self.adb.setup_forward(local_port=port, remote_port=18765)
                token = await self.adb.fetch_portal_token()
                client = await self._connection.enter_async_context(
                    PortalClient(token, port)
                )
                self.phone = PhoneController(client, self.adb)
            self.ping = await self.phone.ping()
        except (OSError, WebSocketException, RuntimeError, ValueError) as exc:
            await self._connection.aclose()
            log.warning("Starting offline: %s", exc)
            self.phone = None
            return
        if self.model is None and self.settings.deepseek_api_key:
            self.model = DeepSeekClient(self.settings)
            self._resources.push_async_callback(self.model.close)
        self.kernel = AgentKernel(
            self.settings, self.phone, self.store, self.model, self.arbiter, self.bus
        )
        self._watch_task = asyncio.create_task(self._listen(self.phone.client))
        self.status_changed()

    async def _listen(self, client: PortalClient):
        try:
            await self.watch.run(client)
        except (OSError, WebSocketException, RuntimeError, ValueError) as exc:
            log.error("Portal event stream stopped: %s", exc, exc_info=True)
        finally:
            self.ping = None
            self.bus.clear_viewport()
            await self.watch.close()
            await self.missions.stop()
            await self._connection.aclose()
            self.status_changed()

    async def close(self):
        try:
            if self._watch_task is not None:
                self._watch_task.cancel()
                await asyncio.wait({self._watch_task})
                if not self._watch_task.cancelled():
                    self._watch_task.result()
            await self.missions.stop()
            self.ping = None
        finally:
            await self._resources.aclose()

    def status(self) -> dict:
        holder = self.arbiter.holder
        return {
            "connected": self.connected,
            "ping": self.ping.model_dump() if self.ping else None,
            "device_serial": self.serial,
            "lease_owner": holder.owner_id if holder else None,
            "lease_priority": holder.priority.name if holder else None,
            "takeover_active": self.arbiter.takeover_active,
            "watch_enabled": self.watch.enabled,
            "pending_approvals": len(self.store.list_approvals(status="pending")),
            "model": self.settings.deepseek_model,
            "reasoning_effort": self.settings.deepseek_reasoning_effort,
            "model_ready": self.model is not None
            or bool(self.settings.deepseek_api_key),
        }

    def status_changed(self):
        self.bus.publish("status", self.status())

    def require_kernel(self) -> AgentKernel:
        if not self.connected or self.kernel is None:
            raise DeviceOffline("Portal is offline")
        if self.arbiter.takeover_active:
            raise LeaseUnavailable("Emergency takeover is active")
        return self.kernel

    def submit(
        self,
        goal: str,
        source: RunSource,
        max_steps: int | None = None,
        *,
        platform: str = "",
        conversation_key: str = "",
    ) -> TaskRun:
        kernel = self.require_kernel()
        if self.model is None:
            raise DeviceOffline("DEEPSEEK_API_KEY is required to start missions")
        return self.missions.submit(
            kernel,
            goal,
            source,
            max_steps or self.settings.max_agent_steps,
            platform,
            conversation_key,
        )

    async def emergency_stop(self, active: bool):
        if active:
            await self.arbiter.emergency_stop()
            await self.watch.set_enabled(False)
            await self.missions.stop()
        else:
            await self.arbiter.release_takeover()
        self.status_changed()

    async def approve(self, approval_id: str, edited_text: str | None) -> Approval:
        kernel = self.require_kernel()
        approval = await kernel.execute_approved(approval_id, edited_text)
        self.status_changed()
        return approval

    def reject(self, approval_id: str) -> Approval:
        approval = self.store.resolve_approval(approval_id, "rejected")
        run = self.store.get_run(approval.run_id)
        if run.status == "awaiting_human":
            self.missions.finish(approval.run_id, "cancelled", "Rejected by operator")
        self.bus.publish("approval.resolved", approval.model_dump())
        self.status_changed()
        return approval
