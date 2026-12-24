from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional, Tuple


@dataclass
class PIDGains:
    p: float
    i: float
    d: float
    out_thresh: float = 1000.0
    i_thresh: float = 1000.0
    print_d: bool = False


@dataclass
class AltitudeConfig:

    proper_thrust: int = 42000
    kp: float = 20.0
    kd: float = 20.0
    k_accel: float = 20000.0
    scale: float = 1.15
    out_min: int = 38000
    out_max: int = 58000
    ramp_steps: int = 100
    idle_thrust: int = 10


@dataclass
class SensorConfig:
    radio_uri: str = "radio://0/80/2M/E7E7E7E702"
    vicon_port: int = 51001
    vicon_pos_start: int = 4
    vicon_rpy_start: int = 7
    cache_dir: str = "./cache"


    imu_yaw_offset_deg: float = 180.0


@dataclass
class DynamicsConfig:

    model_path: str = ""
    device: str = "auto"


    online_latent_update: bool = False
    latent_update_period_s: float = 1.0
    latent_buffer_size: int = 200
    latent_min_samples: int = 40
    latent_update_steps: int = 20
    latent_learning_rate: float = 0.01
    latent_std_min: float = 0.05
    latent_std_max: float = 5.0
    latent_mean_clip: float = 5.0


    thrust_model_offset: float = 46000.0
    thrust_model_scale: float = 100000.0
    nominal_thrust_norm: float = 0.0


    velocity_model_scale: float = 10.0


    history_pad: str = "current"


@dataclass
class SafetyConfig:
    enabled: bool = True
    filter_enabled: bool = True


    backup_policy: str = "pid"

    task_policy: str = "zero"
    task_policy_weights: Optional[str] = None
    backup_policy_weights: Optional[str] = None
    task_residual_limit_deg: float = 10.0
    backup_correction_limit_deg: float = 15.0
    task_policy_hidden: int = 64
    backup_policy_hidden: int = 64
    max_abs_command_deg: float = 25.0


    c1: float = 1.0
    c2: float = 1.0


    c_star: float = 1.0
    lv: Optional[float] = None
    lf: Optional[float] = None
    lpi: float = 1.0
    beta: float = 2.0
    D: float = 0.1


    use_yaw_in_lyapunov: bool = False
    roa_path: Optional[str] = None
    roa_auto_update: bool = False

    lipschitz_radius: float = 0.05


    filter_offsets_deg: Tuple[float, ...] = (-10.0, -5.0, 0.0, 5.0, 10.0)
    backup_offsets_deg: Tuple[float, ...] = (-10.0, -5.0, 0.0, 5.0, 10.0)
    backup_use_uncertainty: bool = True
    filter_margin: float = 0.0


    ks_enabled: bool = True
    ks_switch_enabled: bool = True
    ks_window: int = 100
    ks_alpha: float = 0.05
    ks_min_samples: int = 30


    collision_enabled: bool = False
    collision_horizon_steps: int = 4
    collision_branch_particles: int = 3
    collision_risk_threshold: float = 0.05
    collision_radius_m: float = 0.06
    collision_use_pruning: bool = True


    collision_action: str = "backup"


    collision_obstacle_offset_m: Tuple[float, float, float] = (0.8, -0.8, -0.27)


@dataclass
class RecordingConfig:
    enabled: bool = True
    directory: str = "./records"
    name: str = "record001"
    save_discrete: bool = True


@dataclass
class ControlConfig:
    sensor: SensorConfig = field(default_factory=SensorConfig)
    dynamics: DynamicsConfig = field(default_factory=DynamicsConfig)
    safety: SafetyConfig = field(default_factory=SafetyConfig)
    recording: RecordingConfig = field(default_factory=RecordingConfig)


    position_pid: PIDGains = field(
        default_factory=lambda: PIDGains(p=0.75, i=0.0, d=0.04, out_thresh=250.0)
    )
    velocity_pid: PIDGains = field(
        default_factory=lambda: PIDGains(
            p=0.02, i=0.0002, d=0.0, out_thresh=15.0, i_thresh=5000.0
        )
    )
    attitude_pid: PIDGains = field(
        default_factory=lambda: PIDGains(p=15.0, i=0.05, d=2.0, out_thresh=50.0)
    )
    altitude: AltitudeConfig = field(default_factory=AltitudeConfig)

    duration_s: float = 40.0


    base_update_period_s: float = 0.01
    safety_update_period_s: float = 1.0 / 15.0


    initial_reference_mode: str = "position"
    initial_reference_velocity_mm_s: Tuple[float, float, float] = (0.0, 0.0, 0.0)


    roll_rate_divisor: float = 1.25
    pitch_rate_divisor: float = 1.25

    verbose: bool = False


def default_config() -> ControlConfig:
    cfg = ControlConfig()
    src_root = Path(__file__).resolve().parent
    cfg.dynamics.model_path = str(src_root / "models" / "meta_regressor_model.pth")
    cfg.safety.task_policy = "mlp"
    cfg.safety.task_policy_weights = str(src_root / "models" / "task_policy.pth")
    cfg.safety.backup_policy = "mlp"
    cfg.safety.backup_policy_weights = str(src_root / "models" / "backup_policy.pth")
    return cfg
