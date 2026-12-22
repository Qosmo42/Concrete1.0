"""Project path resolution.

The project root is discovered from this file's location rather than hard-coded,
so the tree can be moved or renamed without editing any source file. Every writable
artefact (models, logs, recordings, reports) is funnelled through :class:`ProjectPaths`
so that nothing is ever written outside the project.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

# .../ApexRL/apexrl/utils/paths.py -> parents[2] == .../ApexRL
_PROJECT_ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class ProjectPaths:
    """All project-relative directories used by APEXRL."""

    root: Path
    config: Path
    data: Path
    telemetry: Path
    laps: Path
    sectors: Path
    replays: Path
    logs: Path
    reports: Path
    models: Path
    checkpoints: Path
    experiments: Path
    docs: Path
    scripts: Path
    tests: Path

    @staticmethod
    def from_root(root: Path | str) -> "ProjectPaths":
        """Build a path set rooted at ``root``."""
        r = Path(root).resolve()
        return ProjectPaths(
            root=r,
            config=r / "config",
            data=r / "data",
            telemetry=r / "data" / "telemetry",
            laps=r / "data" / "laps",
            sectors=r / "data" / "sectors",
            replays=r / "data" / "replays",
            logs=r / "data" / "logs",
            reports=r / "data" / "reports",
            models=r / "models",
            checkpoints=r / "checkpoints",
            experiments=r / "experiments",
            docs=r / "docs",
            scripts=r / "scripts",
            tests=r / "tests",
        )

    def ensure(self) -> "ProjectPaths":
        """Create every directory if it does not already exist. Idempotent."""
        for directory in (
            self.config,
            self.data,
            self.telemetry,
            self.laps,
            self.sectors,
            self.replays,
            self.logs,
            self.reports,
            self.models,
            self.checkpoints,
            self.experiments,
            self.docs,
        ):
            directory.mkdir(parents=True, exist_ok=True)
        return self

    def relative(self, path: Path | str) -> str:
        """Render ``path`` relative to the project root when possible."""
        p = Path(path)
        try:
            return str(p.resolve().relative_to(self.root))
        except ValueError:
            return str(p)


@lru_cache(maxsize=1)
def get_paths() -> ProjectPaths:
    """Return (and cache) the project path set, creating directories on first use.

    The project root can be overridden with the ``APEXRL_HOME`` environment
    variable, which is useful for tests that need an isolated tree.
    """
    override = os.environ.get("APEXRL_HOME")
    root = Path(override) if override else _PROJECT_ROOT
    return ProjectPaths.from_root(root).ensure()


def project_root() -> Path:
    """Absolute path of the project root."""
    return get_paths().root
