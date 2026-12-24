# SPDX-License-Identifier: AGPL-3.0-only
from contextvars import ContextVar

disconnected = ContextVar("video_disconnect", default=lambda: False)
