from __future__ import annotations

import argparse
import multiprocessing as mp
import time
from pathlib import Path
from typing import Callable, Optional

import numpy as np

from .config import ControlConfig, default_config
from .controller import FlightControlCommand, FlightController
from .crazyflie_io import param_setting, start_async_logging
from .dynamics.meta_regressor import MetaRegressor
from .safety.roa import load_roa_c_star
from .state import DataBlocks
from .vicon import vicon_udp_process


def _value(data, key: str, default: float = 0.0) -> float:
    try:
        return float(data[key])
    except (KeyError, TypeError, ValueError):
        return float(default)


def _safety_mode_code(decision) -> float:
    if decision is None:
        return 0.0
    if decision.mode == "task":
        return 1.0
    if decision.mode == "filtered":
        return 2.0
    if decision.mode.startswith("backup"):
        return 3.0
    return 0.0


def _record_tick(
    cfg: ControlConfig,
    db: DataBlocks,
    cmd: FlightControlCommand,
    pos_mm,
    vicon_rpy_rad,
) -> None:
    base = cmd.base
    decision = cmd.decision
    db.proper_thrust = cfg.altitude.proper_thrust
    db.proper_az = 0.005
    db.pos_out = np.asarray(base.pos_out_body_mm_s, dtype=float)
    db.vel_out = np.asarray(base.vel_out_deg, dtype=float)
    db.att_out = np.asarray(cmd.attitude_rate_cmd, dtype=float)
    db.height_out = int(base.thrust_out)
    extra = {
        "safety_mode": _safety_mode_code(decision),
        "safety_label": decision.mode if decision is not None else "disabled",
        "v_lyap": float(decision.v_current) if decision is not None else 0.0,
        "v_next_lyap": float(decision.v_next) if decision is not None else 0.0,
        "ks_stat": float(decision.ks_statistic) if decision is not None else 0.0,
        "ks_fail": float(decision.ks_failed) if decision is not None else 0.0,
        "collision_risk": (
            float(decision.collision_probability) if decision is not None else 0.0
        ),
        "u_roll_cmd": float(cmd.final_action[0]),
        "u_pitch_raw_cmd": float(cmd.final_action[1]),
        "task_res_roll": (
            float(decision.task_residual[0]) if decision is not None else 0.0
        ),
        "task_res_pitch": (
            float(decision.task_residual[1]) if decision is not None else 0.0
        ),
        "ref_x": float(base.reference_pos_mm[0]),
        "ref_y": float(base.reference_pos_mm[1]),
        "ref_z": float(base.reference_pos_mm[2]),
        "ref_vx": float(base.reference_vel_world_mm_s[0]),
        "ref_vy": float(base.reference_vel_world_mm_s[1]),
        "ref_vz": float(base.reference_vel_world_mm_s[2]),
        "ref_mode": 0.0 if base.mode == "position" else 1.0,
    }
    db.append_record_discrete(
        base.pos_error_body_mm,
        pos_mm,
        base.vel_body_mm_s,
        vicon_rpy_rad,
        base.target_pos_mm,
        extra=extra,
    )
    db.append_record(
        base.pos_error_body_mm,
        pos_mm,
        base.vel_body_mm_s,
        vicon_rpy_rad,
        base.target_pos_mm,
        extra=extra,
    )


def run_control_loop(
    cfg: ControlConfig,
    db: DataBlocks,
    controller: FlightController,
    state_fn: Callable,
    apply_fn: Callable,
    idle_fn: Callable,
    emergency_value,
    course_value,
    duration_s: Optional[float] = None,
) -> None:
    duration = float(cfg.duration_s if duration_s is None else duration_s)
    period = float(cfg.base_update_period_s)
    t0 = time.perf_counter()
    next_tick = t0
    try:
        while True:
            now = time.perf_counter()
            if now - t0 >= duration:
                break
            if emergency_value is not None and emergency_value.value:
                print("[ctrl] emergency stop")
                break
            if now < next_tick:
                time.sleep(next_tick - now)
                now = time.perf_counter()

            pos, vel_world, vicon_rpy, imu_rpy, estm_az = state_fn()
            command_id = -1 if course_value is None else int(course_value.value)
            if command_id >= 0:
                controller.apply_course_command(command_id, pos)
                course_value.value = -1
            cmd = controller.step(
                now,
                pos,
                vel_world,
                vicon_rpy,
                imu_rpy,
                estm_az,
            )
            apply_fn(cmd, period)
            if cfg.recording.enabled:
                _record_tick(cfg, db, cmd, pos, vicon_rpy)

            next_tick += period
            if next_tick < now:
                next_tick = now + period
    except KeyboardInterrupt:
        print("[ctrl] interrupted")
    finally:
        try:
            idle_fn()
        except Exception as exc:
            print("[ctrl] idle command failed: %s" % (exc,))
        time.sleep(0.5)
        if cfg.recording.enabled:
            db.save(cfg.recording.directory, cfg.recording.name)
            print("[ctrl] record saved to %s" % (Path(cfg.recording.directory),))


def _run_hardware(cfg: ControlConfig, regressor: MetaRegressor) -> int:
    import keyboard

    import cflib.crtp
    from cflib.crazyflie import Crazyflie
    from cflib.crazyflie.syncCrazyflie import SyncCrazyflie

    rigid_pos = mp.Array("f", [0.0, 0.0, 0.0])
    rigid_vel = mp.Array("f", [0.0, 0.0, 0.0])
    rigid_rpy = mp.Array("f", [0.0, 0.0, 0.0])
    stop_event = mp.Event()
    ready_flag = mp.Value("b", 0)
    emergency_stop = mp.Value("b", False)
    change_course = mp.Value("i", -1)
    db = DataBlocks(cfg.altitude.proper_thrust, cfg.sensor.imu_yaw_offset_deg)
    vicon_process = mp.Process(
        target=vicon_udp_process,
        args=(
            cfg.sensor.vicon_port,
            rigid_pos,
            rigid_vel,
            rigid_rpy,
            cfg.sensor.vicon_pos_start,
            cfg.sensor.vicon_rpy_start,
            stop_event,
            ready_flag,
        ),
        daemon=True,
    )

    def on_emergency_stop():
        emergency_stop.value = True

    def on_course(command_id):
        change_course.value = int(command_id)

    try:
        vicon_process.start()
        keyboard.add_hotkey("q", on_emergency_stop)
        for key, command_id in (
            ("w", 0),
            ("a", 1),
            ("s", 2),
            ("d", 3),
            ("z", 4),
            ("x", 5),
            ("n", 11),
            ("m", 12),
        ):
            keyboard.add_hotkey(key, on_course, args=(command_id,))

        cf = Crazyflie(rw_cache=cfg.sensor.cache_dir)
        cflib.crtp.init_drivers()
        with SyncCrazyflie(cfg.sensor.radio_uri, cf=cf) as scf:
            param_setting(scf.cf, 0)
            time.sleep(1.0)
            start_async_logging(scf, db)
            time.sleep(1.0)
            deadline = time.time() + 5.0
            while not ready_flag.value and time.time() < deadline:
                time.sleep(0.01)
            if not ready_flag.value:
                print("[ctrl] no VICON packet received; aborting")
                return 1
            if not all(item is not None for item in db.sensor_data[:4]):
                print("[ctrl] no Crazyflie log data; aborting")
                return 1

            initial_pos = np.array(rigid_pos, dtype=float)
            controller = FlightController(cfg, regressor)
            controller.initialize(initial_pos)

            def state_fn():
                data_stab = db.sensor_data[0] or {}
                data_estm = db.sensor_data[3] or {}
                pos = np.array(rigid_pos, dtype=float)
                vel = np.array(rigid_vel, dtype=float)
                rpy = np.array(rigid_rpy, dtype=float)
                imu_rpy = np.array(
                    [
                        _value(data_stab, "stabilizer.roll"),
                        _value(data_stab, "stabilizer.pitch"),
                        _value(data_stab, "stabilizer.yaw")
                        + cfg.sensor.imu_yaw_offset_deg,
                    ]
                )
                estm_az = _value(data_estm, "stateEstimate.az")
                return pos, vel, rpy, imu_rpy, estm_az

            def apply_fn(cmd: FlightControlCommand, dt: float):
                scf.cf.commander.send_setpoint(
                    float(cmd.attitude_rate_cmd[0]) / cfg.roll_rate_divisor,
                    -float(cmd.attitude_rate_cmd[1]) / cfg.pitch_rate_divisor,
                    0,
                    int(cmd.thrust_int),
                )

            def idle_fn():
                scf.cf.commander.send_setpoint(0, 0, 0, int(cfg.altitude.idle_thrust))

            run_control_loop(
                cfg,
                db,
                controller,
                state_fn,
                apply_fn,
                idle_fn,
                emergency_stop,
                change_course,
            )
        return 0
    finally:
        stop_event.set()
        if vicon_process.is_alive():
            vicon_process.join(timeout=1.0)
            if vicon_process.is_alive():
                vicon_process.terminate()
        try:
            keyboard.clear_all_hotkeys()
        except Exception:
            pass


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Paper-aligned safe Crazyflie controller"
    )
    parser.add_argument("--duration", type=float, default=None, help="flight seconds")
    parser.add_argument("--radio", default=None, help="Crazyflie radio URI")
    parser.add_argument("--vicon-port", type=int, default=None)
    parser.add_argument("--model", default=None, help="meta-regressor .pth")
    parser.add_argument("--roa", default=None, help="ROA JSON file")
    parser.add_argument("--record-dir", default=None)
    parser.add_argument("--record-name", default=None)
    parser.add_argument(
        "--safety",
        dest="safety",
        action="store_true",
        default=None,
        help="enable the safety supervisor",
    )
    parser.add_argument(
        "--no-safety", dest="safety", action="store_false", help="disable supervisor"
    )
    parser.add_argument(
        "--backup",
        choices=("pid", "search", "mlp"),
        default=None,
        help="backup policy implementation",
    )
    parser.add_argument(
        "--task",
        choices=("zero", "mlp"),
        default=None,
        help="task policy implementation",
    )
    parser.add_argument("--task-weights", default=None)
    parser.add_argument("--backup-weights", default=None)
    parser.add_argument(
        "--collision",
        dest="collision",
        action="store_true",
        default=None,
        help="enable particle collision-risk checks",
    )
    parser.add_argument(
        "--no-collision", dest="collision", action="store_false"
    )
    parser.add_argument(
        "--online-latent",
        dest="online_latent",
        action="store_true",
        default=None,
        help="enable online Eq. (37) latent update",
    )
    parser.add_argument(
        "--no-online-latent", dest="online_latent", action="store_false"
    )
    parser.add_argument(
        "--record",
        dest="record",
        action="store_true",
        default=None,
        help="save flight records",
    )
    parser.add_argument("--no-record", dest="record", action="store_false")
    parser.add_argument("--verbose", action="store_true")
    return parser


def apply_overrides(cfg: ControlConfig, args) -> None:
    if args.duration is not None:
        cfg.duration_s = args.duration
    if args.radio is not None:
        cfg.sensor.radio_uri = args.radio
    if args.vicon_port is not None:
        cfg.sensor.vicon_port = args.vicon_port
    if args.model is not None:
        cfg.dynamics.model_path = args.model
    if args.safety is not None:
        cfg.safety.enabled = args.safety
    if args.backup is not None:
        cfg.safety.backup_policy = args.backup
    if args.task is not None:
        cfg.safety.task_policy = args.task
    if args.task_weights is not None:
        cfg.safety.task_policy_weights = args.task_weights
    if args.backup_weights is not None:
        cfg.safety.backup_policy_weights = args.backup_weights
    if args.collision is not None:
        cfg.safety.collision_enabled = args.collision
    if args.online_latent is not None:
        cfg.dynamics.online_latent_update = args.online_latent
    if args.record is not None:
        cfg.recording.enabled = args.record
    if args.record_dir is not None:
        cfg.recording.directory = args.record_dir
    if args.record_name is not None:
        cfg.recording.name = args.record_name
    if args.roa is not None:
        cfg.safety.roa_path = args.roa
        value = load_roa_c_star(args.roa)
        if value is not None:
            cfg.safety.c_star = value
    if args.verbose:
        cfg.verbose = True


def main(argv=None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    cfg = default_config()
    apply_overrides(cfg, args)
    print(
        "[cfg] safety=%s backup=%s task=%s collision=%s online_latent=%s c_star=%.3f"
        % (
            cfg.safety.enabled,
            cfg.safety.backup_policy,
            cfg.safety.task_policy,
            cfg.safety.collision_enabled,
            cfg.dynamics.online_latent_update,
            cfg.safety.c_star,
        )
    )
    if cfg.dynamics.online_latent_update:
        print(
            "[warn] online q_phi update is synchronous; it can block the 15 Hz "
            "control loop for seconds. Keep it disabled in flight until moved "
            "to a background worker."
        )
    if cfg.safety.collision_enabled and cfg.safety.backup_policy != "pid":
        print(
            "[warn] collision rollout currently uses the static PID backup "
            "approximation, not a learned/search backup policy."
        )
    try:
        regressor = MetaRegressor(
            cfg.dynamics.model_path,
            device=cfg.dynamics.device,
            velocity_scale=cfg.dynamics.velocity_model_scale,
        )
    except Exception as exc:
        print("[ctrl] failed to load meta-regressor %s: %s" % (cfg.dynamics.model_path, exc))
        return 2
    return _run_hardware(cfg, regressor)


if __name__ == "__main__":
    raise SystemExit(main())
