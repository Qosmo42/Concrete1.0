"""
Track loading, centerline management, and map registry.

Loads track assets (map PNG/YAML, centerline CSV, raceline CSV) from the
tracks/ directory and provides a unified interface for all circuit data.

Fixes from original racing-rl:
- Uses track-name registry instead of fragile path construction
- Validates map/centerline consistency on load
- Supports all planned circuits: Melbourne, Monza, Spa, Catalunya,
  Silverstone, Montreal, Yas Marina
"""

import pathlib
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

import numpy as np
import yaml


@dataclass
class TrackSpec:
    """Track map specification loaded from YAML."""
    image: str
    resolution: float
    origin: Tuple[float, float, float]
    negate: int = 0
    occupied_thresh: float = 0.65
    free_thresh: float = 0.196


@dataclass
class Track:
    """
    Represents a loaded racing circuit with map and centerline data.

    Attributes:
        name: Human-readable track name
        filepath: Path to the map image (without extension)
        ext: Map image file extension
        centerline: Nx4 array of (x, y, w_right, w_left) centerline points
        raceline: Optional Nx2+ array of racing line points
        spec: Track map specification
        total_length: Total arc length of the centerline in meters
        cumulative_s: Cumulative arc length at each centerline point
    """
    name: str
    filepath: str
    ext: str
    centerline: np.ndarray
    spec: TrackSpec
    raceline: Optional[np.ndarray] = None
    total_length: float = 0.0
    cumulative_s: np.ndarray = field(default_factory=lambda: np.array([]))

    def __post_init__(self):
        """Build a closed polygon, including the last-to-first segment.

        ``cumulative_s[i]`` is the start of segment i; its final value is
        therefore smaller than ``total_length``. Repeated closure endpoints
        are normalized so they do not create a zero-length closing segment.
        """
        points = np.asarray(self.centerline, dtype=np.float64)
        if points.ndim != 2 or points.shape[1] < 2 or len(points) < 3:
            raise ValueError("A circuit requires at least three XY centerline points")
        if not np.isfinite(points).all():
            raise ValueError("Centerline contains non-finite values")
        if np.linalg.norm(points[-1, :2] - points[0, :2]) < 1e-8:
            points = points[:-1]
        if len(points) < 3:
            raise ValueError("A circuit requires three distinct centerline points")
        if points.shape[1] >= 4 and np.any(points[:, 2:4] <= 0):
            raise ValueError("Centerline half widths must be positive")
        self.centerline = points.copy()
        self.segment_vectors = np.roll(points[:, :2], -1, axis=0) - points[:, :2]
        self.segment_lengths = np.linalg.norm(self.segment_vectors, axis=1)
        if np.any(self.segment_lengths < 1e-8):
            raise ValueError("Centerline has consecutive duplicate points")
        self.cumulative_s = np.concatenate([[0.0], np.cumsum(self.segment_lengths[:-1])])
        self.total_length = float(np.sum(self.segment_lengths))
        self.segment_headings = np.arctan2(self.segment_vectors[:, 1], self.segment_vectors[:, 0])


class TrackRegistry:
    """
    Registry of available tracks with consistent loading.

    Usage:
        registry = TrackRegistry(tracks_dir="tracks/")
        track = registry.load("Melbourne")
    """

    def __init__(self, tracks_dir: str = "tracks"):
        self._tracks_dir = pathlib.Path(tracks_dir)
        self._cache: Dict[str, Track] = {}

    def available_tracks(self) -> List[str]:
        """Return names of all tracks with valid map + centerline."""
        tracks = []
        if self._tracks_dir.exists():
            for d in self._tracks_dir.iterdir():
                if (d.is_dir() and list(d.glob("*.yaml")) + list(d.glob("*.yml"))
                        and list(d.glob("*centerline*"))):
                    name = d.stem.replace(" ", "")
                    tracks.append(name)
        return sorted(tracks)

    def load(self, track_name: str) -> Track:
        """
        Load a track by name, using cache for repeated access.

        Args:
            track_name: Name of the track (case-sensitive, no spaces)

        Returns:
            Track object with loaded centerline and map specification

        Raises:
            FileNotFoundError: If track directory or required files not found
        """
        if track_name in self._cache:
            return self._cache[track_name]

        track_dir = self._find_track_dir(track_name)
        spec = self._load_spec(track_dir)
        centerline = self._load_centerline(track_dir)
        raceline = self._load_raceline(track_dir)

        # Determine map filepath (without extension) and extension
        map_img = track_dir / spec.image
        if not map_img.is_file():
            raise FileNotFoundError(f"Map image not found: {map_img}")
        filepath = str(map_img.with_suffix(""))
        ext = map_img.suffix

        track = Track(
            name=track_name,
            filepath=filepath,
            ext=ext,
            centerline=centerline,
            spec=spec,
            raceline=raceline,
        )

        self._cache[track_name] = track
        return track

    def _find_track_dir(self, track_name: str) -> pathlib.Path:
        """Find the directory for a given track name."""
        for d in self._tracks_dir.iterdir():
            if d.is_dir() and track_name == d.stem.replace(" ", ""):
                return d
        raise FileNotFoundError(
            f"No track directory matching '{track_name}' in {self._tracks_dir}"
        )

    def _load_spec(self, track_dir: pathlib.Path) -> TrackSpec:
        """Load track YAML specification."""
        yaml_files = list(track_dir.glob("*.yaml")) + list(track_dir.glob("*.yml"))
        if not yaml_files:
            raise FileNotFoundError(f"No YAML spec found in {track_dir}")

        with open(yaml_files[0], "r") as f:
            data = yaml.safe_load(f)

        return TrackSpec(
            image=data.get("image", ""),
            resolution=data.get("resolution", 0.05),
            origin=tuple(data.get("origin", [0.0, 0.0, 0.0])),
            negate=data.get("negate", 0),
            occupied_thresh=data.get("occupied_thresh", 0.65),
            free_thresh=data.get("free_thresh", 0.196),
        )

    def _load_centerline(self, track_dir: pathlib.Path) -> np.ndarray:
        """Load centerline CSV (x, y, w_right, w_left)."""
        csv_files = list(track_dir.glob("*centerline*")) + list(
            track_dir.glob("*raceline*")
        )
        centerline_files = [f for f in csv_files if "centerline" in f.name.lower()]

        if not centerline_files:
            raise FileNotFoundError(f"No centerline file found in {track_dir}")

        target_file = centerline_files[0]
        delim = self._detect_delimiter(target_file)
        return np.loadtxt(target_file, delimiter=delim, comments="#")

    def _load_raceline(self, track_dir: pathlib.Path) -> Optional[np.ndarray]:
        """Load optional raceline CSV."""
        raceline_files = [
            f
            for f in track_dir.glob("*raceline*")
            if "centerline" not in f.name.lower()
        ]
        if raceline_files:
            target_file = raceline_files[0]
            delim = self._detect_delimiter(target_file)
            return np.loadtxt(target_file, delimiter=delim, comments="#")
        return None

    @staticmethod
    def _detect_delimiter(csv_path: pathlib.Path) -> str:
        """Detect whether CSV uses comma or semicolon as delimiter."""
        with open(csv_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#"):
                    return ";" if ";" in line else ","
        return ","
