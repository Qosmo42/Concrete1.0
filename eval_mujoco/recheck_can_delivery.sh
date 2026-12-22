#!/usr/bin/env bash
set -e
cd "$(dirname "${BASH_SOURCE[0]}")/.."
source toolchain/activate.sh
exec "${CAN_DELIVERY_PYTHON:-python}" eval_mujoco/recheck_can_delivery.py "$@"
