# SPDX-License-Identifier: AGPL-3.0-only
"""No model weights or backend required. Exercise local native modules on one CUDA GPU."""

from pathlib import Path
from types import SimpleNamespace as NS
import http.client
import socket
import sys
import threading
import time

import torch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "native"))
import glimmer_http
import glimmer_loop
import glimmer_round


def http_check():
    def handle(pipe, method, path, headers, body, port):
        pipe.start(200, "text/plain")
        pipe.write(b"ok")
        pipe.finish()

    listener = glimmer_http.Listener(handle)
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    thread = threading.Thread(target=listener.serve, args=(port,), daemon=True)
    thread.start()
    try:
        for _ in range(200):
            if listener.running():
                break
            time.sleep(0.01)
        assert listener.running()
        client = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        try:
            client.request("GET", "/health")
            response = client.getresponse()
            assert response.status == 200 and response.read() == b"ok"
        finally:
            client.close()
    finally:
        listener.stop()
        thread.join(timeout=5)
        assert not thread.is_alive()
    print("PASS loopback HTTP response and shutdown")


def verify_check():
    # Accept token 3, then reject 9 and rewind two positions across a page boundary.
    pages = [NS(kv_position=4), NS(kv_position=1)]
    seq = NS(kv_position=3, allocated_pages=pages)

    def noop():
        return None

    job = NS(
        receive_logits=lambda row: (row.argmax(-1), None, None, None),
        receive_sample=lambda logits, token, *unused: (False, token, False),
        checkpoint_rewound=False,
        accepted_draft_tokens=0,
        rejected_draft_tokens=0,
        sequences=[seq],
        prepare_logit_mask=noop,
        prepare_sampling_past_ids=noop,
        is_stash_boundary=lambda: False,
    )
    ids = torch.tensor([[3, 4, 5, 6]], device="cuda")
    logits = torch.nn.functional.one_hot(ids, num_classes=16).float()
    dest = torch.empty((1, 4), dtype=torch.long, pin_memory=True)
    staged = glimmer_round.stage(job, logits, dest, 4, False)
    torch.cuda.synchronize()
    assert torch.equal(ids.cpu(), dest)
    state = []
    used, keep, rejected, token = glimmer_round.verify(
        job,
        logits,
        staged,
        torch.tensor([[3, 9, 5]]),
        0,
        4,
        [NS(rewind=state.append)],
        4,
        [],
        [],
        [],
        set(),
    )
    assert (used, keep, rejected, token.item()) == (2, 2, 2, 4)
    assert job.accepted_draft_tokens == 1 and job.rejected_draft_tokens == 2
    assert state == [2] and [p.kv_position for p in pages] == [3, 0]
    print("PASS CUDA sample staging, DFlash2 acceptance, rejection and two-page rollback")


def norm_check():
    torch.manual_seed(811)
    shape = (1, 16, 6656)
    weight = NS(weight=(torch.randn(6656, device="cuda") * 0.1).bfloat16(), rms_norm_eps=1e-6)
    desc = [(None, None, False, False, weight, weight, weight, weight)] * 52
    x = torch.randn(shape, device="cuda")
    y = torch.randn_like(x)
    h = torch.empty_like(x, dtype=torch.float16)

    def rms(t):
        return (
            t
            * torch.rsqrt(t.square().mean(-1, keepdim=True) + weight.rms_norm_eps)
            * (1 + weight.weight.float())
        )

    expected = x + rms(y)
    plan = glimmer_loop.Plan(desc, h, y, None, True)
    plan.fixture(x)
    torch.cuda.synchronize()
    torch.testing.assert_close(x, expected, atol=3e-6, rtol=3e-6)
    torch.testing.assert_close(h.float(), rms(expected), atol=2e-5, rtol=7e-4)
    print("PASS fused CUDA normalization against PyTorch reference")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O to enable validation")
    print(torch.cuda.get_device_name(0), torch.cuda.get_device_capability(0))
    http_check()
    verify_check()
    norm_check()
