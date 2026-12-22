#!/usr/bin/env bash
# Fetch only the official Can PH checkpoint and config for local use.
set -euo pipefail
cd "$(dirname "$0")/.."
base=https://diffusion-policy.cs.columbia.edu/data/experiments/image/can_ph/diffusion_policy_cnn
mkdir -p data/can
fetch_verified() {
    local relative=$1 output=data/can/$2 digest=$3
    if [[ -e "$output" ]]; then
        printf '%s  %s\n' "$digest" "$output" | sha256sum --check
        return
    fi
    curl --proto '=https' --proto-redir '=https' --fail --location --retry 3 \
        --continue-at - --output "$output.part" "$base/$relative"
    printf '%s  %s\n' "$digest" "$output.part" | sha256sum --check
    mv -n -- "$output.part" "$output"
}
fetch_verified config.yaml config.yaml 5affaa6c7c14707883acdfe9a22109f9e52bf2079dfdf1c183fb9d5c8aac6850
fetch_verified train_0/checkpoints/epoch=0350-test_mean_score=1.000.ckpt official.ckpt \
    54cacc92b29b4ef1432e4421869e4020b048b2930e7145cb57757c9149b5b7b7
