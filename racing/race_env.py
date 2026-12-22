"""Real single-car F1TENTH environment with independent lap verification."""
from pathlib import Path
import gymnasium as gym
import numpy as np
from racing.actions import STEERING_MAX, build_action_space, translate_action
from racing.lap_validator import LapValidator, TerminationReason
from racing.observations import build_observation_space, compute_observation
from racing.progress import ProgressTracker
from racing.rewards import DEFAULT_REWARD_CONFIG, compute_reward
from racing.simulator_adapter import F1TenthAdapter
from racing.tracks import TrackRegistry


class RaceEnv(gym.Env):
    """One action advances one physics timestep (default .01 s).

    Off-track means vehicle centre exceeds the centreline width. Native F110
    collision remains separate. Pose is privileged info for controllers and
    recorders; O1 policy inputs contain only sensors and vehicle state.
    """
    metadata = {"render_modes": ["rgb_array"], "render_fps": 30}
    simulator_backend = "f1tenth-vendored"

    def __init__(self, track_name="Melbourne", tracks_dir="tracks",
                 observation_type="O1", action_type="steering_only",
                 fixed_speed=2.0, lidar_beams=36, reward_config=None,
                 max_episode_steps=60_000, render_mode=None, timestep=.01,
                 preview_points=10, preview_distance=5.0):
        super().__init__()
        if render_mode not in (None, "rgb_array"):
            raise ValueError("Use render_mode='rgb_array' or None")
        if not np.isfinite(timestep) or timestep <= 0:
            raise ValueError("timestep must be positive and finite")
        if max_episode_steps < 1 or int(max_episode_steps) != max_episode_steps:
            raise ValueError("max_episode_steps must be a positive integer")
        if not np.isfinite(fixed_speed) or not .5 <= fixed_speed <= 10:
            raise ValueError("fixed_speed must be between .5 and 10 m/s")
        if lidar_beams < 1 or preview_points < 1 or preview_distance <= 0:
            raise ValueError("Observation counts and distance must be positive")
        self.render_mode, self.timestep = render_mode, float(timestep)
        if tracks_dir == "tracks" and not Path(tracks_dir).exists():
            tracks_dir = str(Path(__file__).resolve().parents[1] / "tracks")
        self._registry = TrackRegistry(tracks_dir)
        self._track = self._registry.load(track_name)
        self._track_name = self._track.name
        self._obs_type, self._action_type = observation_type, action_type
        self._fixed_speed, self._lidar_beams = float(fixed_speed), int(lidar_beams)
        self._preview_points, self._preview_distance = int(preview_points), float(preview_distance)
        self._max_episode_steps = int(max_episode_steps)
        self._reward_config = dict(DEFAULT_REWARD_CONFIG)
        if reward_config:
            self._reward_config.update(reward_config)
        self.observation_space = build_observation_space(observation_type, lidar_beams, preview_points)
        self.action_space = build_action_space(action_type)
        self._progress_tracker = ProgressTracker(self._track, timestep=self.timestep, max_speed=10.)
        self._lap_validator = LapValidator(self._track, self._progress_tracker)
        self._adapter = F1TenthAdapter(self._track.filepath, self._track.ext, timestep=self.timestep)
        self._step_count, self._last_steering = 0, 0.
        self._raw, self._obs, self._done = None, None, True
        self._start_pose_id = "grid"

    def _start_pose(self, options):
        if "pose" in options:
            if "start_index" in options:
                raise ValueError("Specify pose or start_index, not both")
            pose = np.asarray(options["pose"], dtype=np.float64)
            if pose.shape != (3,) or not np.all(np.isfinite(pose)):
                raise ValueError("pose must be finite [x,y,heading]")
            self._start_pose_id = str(options.get("start_pose_id", "custom"))
            return pose
        index = options.get("start_index", 0)
        if not isinstance(index, (int, np.integer)) or not 0 <= index < len(self._track.centerline):
            raise ValueError("start_index must be a valid centerline index")
        points = self._track.centerline[:, :2]
        tangent = points[(index + 1) % len(points)] - points[index]
        if np.linalg.norm(tangent) < 1e-10:
            tangent = points[index] - points[(index - 1) % len(points)]
        self._start_pose_id = str(options.get("start_pose_id", f"waypoint_{index}"))
        return np.array([*points[index], np.arctan2(tangent[1], tangent[0])])

    @staticmethod
    def _valid_raw(raw):
        return (np.asarray(raw["position"]).shape == (2,)
                and np.all(np.isfinite(raw["position"]))
                and np.all(np.isfinite(raw["scan"]))
                and all(np.isfinite(raw[k]) for k in ("heading", "speed", "yaw_rate")))

    def _observation(self):
        return compute_observation(
            self._obs_type, self._raw["scan"], self._raw["speed"], self._raw["yaw_rate"],
            self._last_steering / STEERING_MAX, lidar_beams=self._lidar_beams,
            track=self._track, position=self._raw["position"], heading=self._raw["heading"],
            preview_points=self._preview_points, preview_distance=self._preview_distance)

    def _info(self, reason=TerminationReason.NONE, collision=False, off_track=False, delta=0.):
        tracker = self._progress_tracker
        return dict(track=self._track_name, simulator=self.simulator_backend,
                    position=np.asarray(self._raw["position"]).copy(),
                    heading=float(self._raw["heading"]), speed=float(self._raw["speed"]),
                    yaw_rate=float(self._raw["yaw_rate"]), steering=float(self._last_steering),
                    sim_time=self._step_count*self.timestep, timestep=self.timestep,
                    step=self._step_count, start_pose_id=self._start_pose_id,
                    progress=float(tracker.episode_progress), progress_max=float(tracker.max_progress),
                    progress_delta=float(delta), lap_count=int(self._lap_validator.laps_completed),
                    collision=bool(collision), off_track=bool(off_track),
                    valid_transition=bool(tracker.valid_transition),
                    lateral_distance=float(tracker.lateral_distance), termination_reason=reason.value)

    def reset(self, seed=None, options=None):
        super().reset(seed=seed)
        self._step_count, self._last_steering = 0, 0.
        sim_seed = int(self.np_random.integers(0, 2**31-1))
        raw, _ = self._adapter.reset(seed=sim_seed, options={"pose": self._start_pose(options or {})})
        if not self._valid_raw(raw):
            raise RuntimeError("Simulator reset returned invalid state")
        self._raw = raw
        self._progress_tracker.reset(raw["position"], raw["heading"])
        self._lap_validator.reset()
        self._done = False
        self._obs = self._observation()
        return self._obs.copy(), self._info(collision=raw["collision"])

    def step(self, action):
        if self._raw is None or self._done:
            raise RuntimeError("Call reset() before stepping a new episode")
        action = np.asarray(action, dtype=np.float32)
        if action.shape != self.action_space.shape:
            raise ValueError(f"Expected action shape {self.action_space.shape}")
        if not np.all(np.isfinite(action)):
            self._done = True
            return self._obs.copy(), self._invalid_reward(0.), True, False, self._info(TerminationReason.INVALID_STATE)
        action = np.clip(action, self.action_space.low, self.action_space.high)
        steering, speed = translate_action(action, self._action_type, self._fixed_speed)
        raw, _, _, _, _ = self._adapter.step(np.array([steering, speed]))
        self._step_count += 1
        if not self._valid_raw(raw):
            self._done = True
            return self._obs.copy(), self._invalid_reward(self.timestep), True, False, self._info(TerminationReason.INVALID_STATE)
        self._raw = raw
        delta, _, _ = self._progress_tracker.update(raw["position"], raw["heading"])
        collision = bool(raw["collision"])
        off_track = bool(self._progress_tracker.lateral_distance > self._progress_tracker.track_half_width)
        lap, reason = self._lap_validator.update(self._progress_tracker.progress_fraction,
                                                collision=collision, off_track=off_track)
        if not collision and not off_track and not self._progress_tracker.valid_transition:
            reason = TerminationReason.INVALID_STATE
        terminated = bool(collision or off_track or lap or reason == TerminationReason.INVALID_STATE)
        truncated = bool(not terminated and self._step_count >= self._max_episode_steps)
        if truncated:
            reason = TerminationReason.TIMEOUT
        reward = compute_reward(delta, collision, off_track, lap, steering,
                                self._last_steering, self._reward_config,
                                track_length=self._track.total_length, timestep=self.timestep,
                                invalid_state=reason == TerminationReason.INVALID_STATE)
        if reason == TerminationReason.INVALID_STATE:
            reward = min(reward, -1.)
        self._last_steering = float(steering)
        self._obs = self._observation()
        self._done = terminated or truncated
        return self._obs.copy(), float(reward), terminated, truncated, self._info(reason, collision, off_track, delta)

    def _invalid_reward(self, elapsed):
        if self._reward_config.get("type") == "metric_progress_v1":
            return compute_reward(0., False, False, False, config=self._reward_config,
                                  track_length=self._track.total_length, timestep=elapsed,
                                  invalid_state=True)
        return -1.

    def render(self):
        if self.render_mode != "rgb_array" or self._raw is None:
            return None
        from PIL import Image, ImageDraw
        image = Image.open(self._track.filepath+self._track.ext).convert("RGB")
        x, y = self._raw["position"]
        ox, oy, yaw = self._track.spec.origin
        dx, dy = x-ox, y-oy
        px = (dx*np.cos(yaw)+dy*np.sin(yaw))/self._track.spec.resolution
        py = image.height-(-dx*np.sin(yaw)+dy*np.cos(yaw))/self._track.spec.resolution
        ImageDraw.Draw(image).ellipse((px-5, py-5, px+5, py+5), fill="red")
        return np.asarray(image)

    def close(self):
        self._adapter.close()
        self._raw, self._obs, self._done = None, None, True
