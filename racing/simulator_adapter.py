"""Gymnasium boundary around the bundled F110 single-track vehicle and LiDAR.

The preserved archive is never imported: the four MIT physics modules are
vendored under racing._vendor.f110 with a SHA256 provenance/patch manifest.
There is no legacy Gym, OpenGL, lap counter, or toy-physics fallback here.
"""
from pathlib import Path
from typing import Any, Dict, Optional

import gymnasium as gym
import numpy as np


class F1TenthAdapter(gym.Env):
    """One physics step per action, in steering radians and target m/s."""

    metadata = {"render_modes": ["human", "rgb_array"], "render_fps": 30}

    def __init__(self, map_path: str, map_ext: str = ".png",
                 render_mode: Optional[str] = None,
                 sim_params: Optional[Dict[str, Any]] = None,
                 timestep: float = 0.01):
        super().__init__()
        if render_mode not in (None, *self.metadata["render_modes"]):
            raise ValueError(f"Unsupported render_mode: {render_mode}")
        if not np.isfinite(timestep) or timestep <= 0:
            raise ValueError("timestep must be finite and positive")
        path = Path(map_path).expanduser().resolve()
        self.map_path = str(path if path.suffix in (".yaml", ".yml") else path.with_suffix(".yaml"))
        self.map_ext = map_ext
        if not Path(self.map_path).is_file():
            raise FileNotFoundError(self.map_path)
        if not Path(self.map_path).with_suffix(map_ext).is_file():
            raise FileNotFoundError(Path(self.map_path).with_suffix(map_ext))
        self.render_mode = render_mode
        self.timestep = float(timestep)
        self._sim_params = self._default_sim_params()
        if sim_params:
            unknown = set(sim_params) - self._sim_params.keys()
            if unknown:
                raise ValueError(f"Unknown vehicle parameters: {sorted(unknown)}")
            self._sim_params.update(sim_params)
        if not all(np.isfinite(v) for v in self._sim_params.values()):
            raise ValueError("Vehicle parameters must be finite")
        self._sim = None
        self._has_reset = False
        self._step_count = 0
        self._figure = None
        self._scan_size, self._scan_range = 1080, 30.0
        p = self._sim_params
        self.action_space = gym.spaces.Box(
            np.array([p["s_min"], p["v_min"]], dtype=np.float64),
            np.array([p["s_max"], p["v_max"]], dtype=np.float64), dtype=np.float64)
        self.observation_space = gym.spaces.Dict({
            "scan": gym.spaces.Box(0., self._scan_range, (self._scan_size,), dtype=np.float32),
            "position": gym.spaces.Box(-np.inf, np.inf, (2,), dtype=np.float64),
            "heading": gym.spaces.Box(-np.inf, np.inf, (), dtype=np.float64),
            "speed": gym.spaces.Box(-np.inf, np.inf, (), dtype=np.float64),
            "yaw_rate": gym.spaces.Box(-np.inf, np.inf, (), dtype=np.float64),
            "collision": gym.spaces.Discrete(2),
        })

    @staticmethod
    def _default_sim_params():
        return {"mu": 1.0489, "C_Sf": 4.718, "C_Sr": 5.4562,
                "lf": 0.15875, "lr": 0.17145, "h": 0.074, "m": 3.74,
                "I": 0.04712, "s_min": -0.4189, "s_max": 0.4189,
                "sv_min": -3.2, "sv_max": 3.2, "v_switch": 7.319,
                "a_max": 9.51, "v_min": -5.0, "v_max": 20.0,
                "width": 0.31, "length": 0.58}

    def _init_simulator(self):
        # Importing this path does not import legacy Gym or graphical libraries.
        from ._vendor.f110.base_classes import Simulator, Integrator
        self._sim = Simulator(self._sim_params, num_agents=1, seed=0,
                              time_step=self.timestep, integrator=Integrator.Euler)
        self._sim.set_map(self.map_path, self.map_ext)

    def _footprint_collision(self):
        """Also detect stationary wall/out-of-map spawns (upstream TTC needs speed).

        Sample the rectangular body at half a map pixel, including its boundary.
        The upstream moving-car TTC test remains active in Simulator.step.
        """
        car = self._sim.agents[0]
        scanner = car.scan_simulator
        spacing = scanner.map_resolution / 2
        xs = np.linspace(-self._sim_params['length']/2, self._sim_params['length']/2,
                         int(np.ceil(self._sim_params['length']/spacing)) + 1)
        ys = np.linspace(-self._sim_params['width']/2, self._sim_params['width']/2,
                         int(np.ceil(self._sim_params['width']/spacing)) + 1)
        xx, yy = np.meshgrid(xs, ys)
        c, s = np.cos(car.state[4]), np.sin(car.state[4])
        wx = car.state[0] + c * xx.ravel() - s * yy.ravel() - scanner.orig_x
        wy = car.state[1] + s * xx.ravel() + c * yy.ravel() - scanner.orig_y
        mx = scanner.orig_c * wx + scanner.orig_s * wy
        my = -scanner.orig_s * wx + scanner.orig_c * wy
        cols = np.floor(mx / scanner.map_resolution).astype(int)
        rows = np.floor(my / scanner.map_resolution).astype(int)
        outside = ((rows < 0) | (rows >= scanner.map_height) |
                   (cols < 0) | (cols >= scanner.map_width))
        if np.any(outside):
            return True
        return bool(np.any(scanner.map_img[rows, cols] == 0))

    def _observation(self, scan, collision):
        state = self._sim.agents[0].state
        return {"scan": np.clip(scan, 0., self._scan_range).astype(np.float32),
                "position": state[:2].copy(), "heading": float(state[4]),
                "speed": float(state[3]), "yaw_rate": float(state[5]),
                "collision": bool(collision)}

    def _info(self, collision):
        return {"collision": bool(collision), "timestep": self.timestep,
                "physics_steps": self._step_count,
                "sim_time": self._step_count * self.timestep,
                "simulator": "vendored_f110_single_track"}

    def reset(self, *, seed=None, options=None):
        super().reset(seed=seed)
        pose = np.asarray((options or {}).get("pose", [0., 0., 0.]), dtype=np.float64)
        if pose.shape != (3,) or not np.all(np.isfinite(pose)):
            raise ValueError("reset options['pose'] must contain finite x, y, heading")
        if self._sim is None:
            self._init_simulator()
        sim_seed = int(self.np_random.integers(0, 2**31 - 1))
        self._sim.agents[0].seed = sim_seed
        self._sim.reset(pose[None, :])
        self._sim.agent_poses[0] = pose
        self._sim.collisions.fill(0.)
        self._step_count = 0
        self._has_reset = True
        car = self._sim.agents[0]
        scan = car.scan_simulator.scan(pose, car.scan_rng)
        collision = self._footprint_collision()
        self._last_obs = self._observation(scan, collision)
        return self._last_obs, self._info(collision)

    def step(self, action):
        if not self._has_reset:
            raise gym.error.ResetNeeded("Call reset before step")
        action = np.asarray(action, dtype=np.float64)
        if action.shape != (2,) or not np.all(np.isfinite(action)):
            raise ValueError("action must be finite [steering radians, target speed]")
        action = np.clip(action, self.action_space.low, self.action_space.high)
        upstream = self._sim.step(action[None, :])
        self._step_count += 1
        collision = bool(upstream["collisions"][0]) or self._footprint_collision()
        if collision:
            self._sim.agents[0].state[3] = 0.
            self._sim.agents[0].state[5:] = 0.
        self._last_obs = self._observation(upstream["scans"][0], collision)
        return self._last_obs, 0.0, collision, False, self._info(collision)

    def render(self):
        if self.render_mode is None or not self._has_reset:
            return None
        from PIL import Image, ImageDraw
        from ._vendor.f110.collision_models import get_vertices
        scanner = self._sim.agents[0].scan_simulator
        image = Image.fromarray(scanner.map_img.astype(np.uint8)).transpose(
            Image.Transpose.FLIP_TOP_BOTTOM).convert('RGB')
        state = self._sim.agents[0].state
        vertices = get_vertices(np.array([state[0], state[1], state[4]]),
                                self._sim_params['length'], self._sim_params['width'])
        coords = vertices - np.array([scanner.orig_x, scanner.orig_y])
        rotate = np.array([[scanner.orig_c, -scanner.orig_s],
                           [scanner.orig_s, scanner.orig_c]])
        pixel = coords @ rotate / scanner.map_resolution
        pixel[:, 1] = scanner.map_height - 1 - pixel[:, 1]
        ImageDraw.Draw(image).polygon([tuple(p) for p in pixel], fill='red')
        frame = np.asarray(image)
        if self.render_mode == 'rgb_array':
            return frame
        import matplotlib.pyplot as plt
        if self._figure is None:
            self._figure, self._axes = plt.subplots()
            self._artist = self._axes.imshow(frame)
            self._axes.set_title('F110 simulator')
        else:
            self._artist.set_data(frame)
        plt.pause(0.001)
        return None

    def close(self):
        if self._figure is not None:
            import matplotlib.pyplot as plt
            plt.close(self._figure)
            self._figure = None
        self._sim = None
        self._has_reset = False
