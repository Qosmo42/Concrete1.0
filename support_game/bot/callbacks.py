"""Typed inline-button payloads (each fits Telegram's 64-byte limit)."""

from aiogram.filters.callback_data import CallbackData


class HostCb(CallbackData, prefix="h"):
    action: str
    arg: str = ""


class PlayerCb(CallbackData, prefix="p"):
    action: str
    arg: str = ""


class SelectCb(CallbackData, prefix="s"):
    """Project picker. ``purpose``: ``prop`` — player's proposal, ``strat`` — host's strategy vote."""

    purpose: str
    mask: int
    op: str
    index: int = -1


class VoteCb(CallbackData, prefix="v"):
    vote_id: int
    choice: str


class AdjustCb(CallbackData, prefix="a"):
    metric: str
    delta: int


class SurpriseCb(CallbackData, prefix="u"):
    surprise_id: str


class ConfirmCb(CallbackData, prefix="c"):
    action: str


class FormCb(CallbackData, prefix="f"):
    action: str
    token: str


class SessionCb(CallbackData, prefix="g"):
    action: str
    value: int


class TeamCb(CallbackData, prefix="t"):
    action: str


PURPOSE_PROPOSAL = "prop"
PURPOSE_STRATEGY = "strat"
OP_TOGGLE = "t"
OP_SUBMIT = "ok"
OP_CANCEL = "x"
VETO = "veto"
CUSTOM_SURPRISE = "_custom"
