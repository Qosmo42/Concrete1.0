from __future__ import annotations

import time

from .state import DataBlocks


def _param_callback(name, value):
    print("The crazyflie has parameter " + name + " set at number: " + value)


def flight_mode_setting(cf, mode: int = 0) -> None:
    cf.param.add_update_callback(
        group="flightmode", name="stabModePitch", cb=_param_callback
    )
    cf.param.add_update_callback(
        group="flightmode", name="stabModeRoll", cb=_param_callback
    )
    cf.param.add_update_callback(
        group="flightmode", name="stabModeYaw", cb=_param_callback
    )
    cf.param.set_value("flightmode.stabModePitch", mode)
    cf.param.set_value("flightmode.stabModeRoll", mode)
    cf.param.set_value("flightmode.stabModeYaw", mode)
    cf.param.add_update_callback(group="flightmode", name="yawMode", cb=_param_callback)
    cf.param.set_value("flightmode.yawMode", 1)


def pid_param_setting(cf) -> None:

    for axis in ("roll", "pitch", "yaw"):
        for term in ("kp", "ki", "kd"):
            cf.param.add_update_callback(
                group="pid_rate", name="%s_%s" % (axis, term), cb=_param_callback
            )

    cf.param.set_value("pid_rate.roll_kp", 25)
    cf.param.set_value("pid_rate.roll_ki", 2.5)
    cf.param.set_value("pid_rate.roll_kd", 0.15)
    cf.param.set_value("pid_rate.pitch_kp", -25)
    cf.param.set_value("pid_rate.pitch_ki", -2.5)
    cf.param.set_value("pid_rate.pitch_kd", -0.15)


def command_renable(cf) -> None:
    cf.param.add_update_callback(group="supervisor", name="ResetFlag", cb=_param_callback)
    cf.param.set_value("supervisor.ResetFlag", 1)


def param_setting(cf, mode: int = 0) -> None:
    flight_mode_setting(cf, mode)
    pid_param_setting(cf)
    command_renable(cf)


def start_async_logging(scf, db: DataBlocks):
    from cflib.crazyflie.log import LogConfig

    cf = scf.cf
    configs = []

    lg_stab = LogConfig(name="Stabilizer", period_in_ms=10)
    lg_stab.add_variable("stabilizer.roll", "float")
    lg_stab.add_variable("stabilizer.pitch", "float")
    lg_stab.add_variable("stabilizer.yaw", "float")
    lg_stab.add_variable("gyro.x", "float")
    lg_stab.add_variable("gyro.y", "float")

    lg_debg = LogConfig(name="Debug", period_in_ms=10)
    for motor in range(4):
        lg_debg.add_variable("powerDist.mForce%d" % motor, "float")

    lg_ctrl = LogConfig(name="Ctrl", period_in_ms=10)
    for name in ("ctrlr", "ctrlp", "ctrly", "ctrlt"):
        lg_ctrl.add_variable("powerDist." + name, "float")

    lg_estm = LogConfig(name="Estm", period_in_ms=10)
    lg_estm.add_variable("stateEstimate.vx", "float")
    lg_estm.add_variable("stateEstimate.vy", "float")
    lg_estm.add_variable("stateEstimate.vz", "float")
    lg_estm.add_variable("stateEstimate.az", "float")

    lg_debg2 = LogConfig(name="Debug2", period_in_ms=10)
    lg_debg2.add_variable("pid_rate.roll_outP", "float")
    lg_debg2.add_variable("pid_rate.roll_outI", "float")
    lg_debg2.add_variable("pid_rate.roll_outD", "float")
    lg_debg2.add_variable("pid_rate.roll_outFF", "float")

    def make_callback(index):
        def callback(timestamp, data, logconf):
            db.sensor_data[index] = data

        return callback

    lg_stab.data_received_cb.add_callback(make_callback(0))
    lg_debg.data_received_cb.add_callback(make_callback(1))
    lg_ctrl.data_received_cb.add_callback(make_callback(2))
    lg_estm.data_received_cb.add_callback(make_callback(3))
    lg_debg2.data_received_cb.add_callback(make_callback(4))

    for config in (lg_stab, lg_debg, lg_ctrl, lg_estm, lg_debg2):
        cf.log.add_config(config)
        config.start()
        configs.append(config)
    return configs


def wait_for_first_samples(db: DataBlocks, timeout_s: float = 2.0) -> bool:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        if all(item is not None for item in db.sensor_data[:4]):
            return True
        time.sleep(0.01)
    return False
