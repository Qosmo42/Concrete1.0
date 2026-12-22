"""APEXRL - a self-improving deep reinforcement learning research platform for F1 2021.

APEXRL implements the full experimental loop required to answer one question:

    How fast can a continuously learning neural racing driver become when it is
    allowed to improve its policy lap after lap?

The package is deliberately split so that the reinforcement-learning layer never
depends on the presence of the game:

    apexrl.telemetry.f1_2021   raw F1 2021 UDP packet decoding (no game required to test)
    apexrl.mock                synthetic telemetry source used for offline validation
    apexrl.environment         Gymnasium environment wrapping a telemetry source
    apexrl.racing              lap / sector / personal-best bookkeeping
    apexrl.agent               PPO policy
    apexrl.training            training loop, curriculum, checkpointing
    apexrl.analysis            post-lap telemetry analysis and reporting
    apexrl.control             input devices and the safety override

Nothing in this package may report mock-mode numbers as F1 2021 performance.
"""

from __future__ import annotations

__version__ = "0.1.0"
__all__ = ["__version__"]
