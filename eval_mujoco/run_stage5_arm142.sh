#!/usr/bin/env bash
# Activate diffusion-sim first. The default path reuses verified complete stages.
set -euo pipefail
cd "$(dirname "$0")/.."
source toolchain/activate.sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
run=results/can-stage5/closedloop-arm142
models=artifacts/can-stage5
plugin=build/stage5/libcan_plugins.so
mkdir -p "$run"
exec 8>"$run/.pipeline.lock"
flock -n 8
if [[ ! -f "$run/historical.sha256" ]]; then
    find results/can-stage5 "$models" -type f ! -path '*/closedloop-arm142/*' ! -path '*/arm4/*' \
        ! -name .builder.lock -print0 | sort -z | xargs -0 sha256sum > "$run/historical.tmp"
    mv "$run/historical.tmp" "$run/historical.sha256"
fi
case "${1:-all}" in
    all)
        python python_export/stage5_arm4.py
        if [[ ! -f "$models/arm4/noise_pred_net.engine" ]]; then
            bash python_export/build_stage5.sh arm4
        fi
        python -u eval_mujoco/profile_stage5_arm142.py
        python -u python_export/audit_stage5_arm142.py
        python -u eval_mujoco/validate_stage5_arm142.py
        python -u python_export/validate_stage5_local.py
        env -u DISPLAY python -u eval_mujoco/benchmark_stage5_closedloop.py \
            --arms arm1 arm4 arm2 --plugin "$plugin" --gpu 0 --interval-ms 20 \
            2>&1 | tee -a "$run/closedloop.log"
        ;;
    --post)
        test -f "$run/summary.json"
        python eval_mujoco/profile_stage5_arm142.py --summarize-only
        python python_export/audit_stage5_arm142.py
        python eval_mujoco/validate_stage5_arm142.py --compare-only
        ;;
    *) echo "Usage: $0 [--post]" >&2; exit 2 ;;
esac

# Independent correctness check only. Never instrument or time the MuJoCo children here.
for arm in arm1 arm4 arm2; do
    log="$run/$arm/memcheck.log"
    if [[ ! -f "$log" ]]; then
        compute-sanitizer --tool memcheck --error-exitcode 86 \
            python -u eval_mujoco/profile_graph_can.py --mode graph-on --full-trace --warmup 1 --calls 5 \
            --unet-engine "$models/$arm/noise_pred_net.engine" --plugin-library "$plugin" \
            2>&1 | tee "$log.tmp"
        grep -q 'ERROR SUMMARY: 0 errors' "$log.tmp"
        mv "$log.tmp" "$log"
    fi
done
python eval_mujoco/summarize_stage5_arm142.py
python eval_mujoco/plot_stage5_arm142.py
