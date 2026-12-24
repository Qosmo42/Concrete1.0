# SPDX-License-Identifier: AGPL-3.0-only
"""Single-device dispatch for pinned ExLlama 1.7.5 and 817. Hooks live in this process only."""

from pathlib import Path
import os
import sys
import textwrap
import inspect
import atexit
import torch
from exllamav3.generator import Generator
from exllamav3.generator.sampler.custom import CustomSampler, SS_Argmax, SS_Fused

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "native"))
import glimmer_round as cr


def eligible(j, x):
    steps = getattr(j.sampler, "steps", ())
    return (
        type(j.sampler) is CustomSampler
        and len(steps) == 1
        and (
            type(steps[0]) is SS_Argmax
            or (type(steps[0]) is SS_Fused and steps[0].mode == SS_Fused.MODE_GREEDY)
        )
        and not j.filters
        and not j.return_probs
        and not j.return_logits
        and not j.return_top_tokens
        and j.new_tokens > 0
        and j.device_logit_mask is None
        and j.prefix_token is None
        and x.shape[-1] >= j.generator.tokenizer.actual_vocab_size
        and os.getenv("VECTORIZED", "1") == "1"
        and not os.getenv("VERIFY_LOGITS")
    )


def log():
    print("ROUND native cycles,staged,greedy,verified,accepted,rewound", *cr.stats(), flush=True)


def install(args):
    if os.getenv("EXL3_DFLASH2_TREE", "0") != "0":
        raise ValueError("native linear verification requires tree off")
    if os.getenv("TARGET_CPP", "1") == "1":
        import target

        target.install(args)
    orig = Generator.iterate_gen
    # Keep the installed model's pre/post sections verbatim. Substitute only the two linear
    # verifier loops; a constrained job still uses the unmodified per-token LLGuidance path.
    s = inspect.getsource(orig)
    i = s.index("                staged = []\n                for i in range(W):")
    j = s.index("                staged_jobs[id(job)]", i)
    s = (
        s[:i]
        + """                staged = _native_round.stage(job, job_logits, pinned_w[r:r+1, :W], W, _vectorizable(job,job_logits))
"""
        + s[j:]
    )
    i = s.index("                if st is not None:\n                    staged, rng_state = st")
    j = s.index("\n", s.index("                    staged, rng_state = st", i)) + 1
    k = s.index("                if staged is not None and positions_used < W:", j)
    fallback = s[j:k]
    assert "reject_remainder(job, j, i, batch_states)" in fallback
    s = (
        s[:j]
        + """                if (staged is not None and draft_tokens is not None and W>1 and len(job.sequences)==1
                         and not job.filters and self.dflash_draft and not getattr(self,'_dflash2_tree_round',None)):
                    positions_used,accepted_length,rejected,sampled_token=_native_round.verify(
                        job,job_logits,staged,draft_tokens,j,W,batch_states,PAGE_SIZE,results,
                        requeuing_jobs,completed_jobs,rewound_jobs)
                else:
"""
        + textwrap.indent(fallback, "    ")
        + s[k:]
    )
    env = {**inspect.unwrap(orig).__globals__, "_native_round": cr, "_vectorizable": eligible}
    exec(compile(textwrap.dedent(s), "<glimmer verifier>", "exec"), env)
    Generator.iterate_gen = env["iterate_gen"]
    normal = Generator.iterate

    @torch.inference_mode()
    def step(g):
        if (
            len(g.active_jobs) != 1
            or g.pending_jobs
            or not g.dflash_draft
            or g.sparse_head is not None
            or g.hybrid_draft_tokens
            or g.visualizer
            or g.disk_page_cache is not None
            or not g.cache.initialized
            or g.draft_cache is None
            or not g.draft_cache.initialized
            or getattr(g.cache, "owner_serial", None) != getattr(g, "cache_owner_serial", None)
            or (g.pipeline is not None and g.pipeline.busy)
        ):
            return normal(g)
        job = g.active_jobs[0]
        if not job.is_prefill_done() or job.time_first_token is None or len(job.sequences) != 1:
            return normal(g)
        if g.pipeline is not None:
            failures = []
            g.reap_pipeline_failures(failures)
            if failures:
                return failures
        width = g.row_limited(g.num_draft_tokens)
        if not width:
            return normal(g)
        out = cr.iterate(g, job, width)
        if cr.stats()[0] in (1, 32, 256, 1024):
            log()
        return out

    Generator.iterate = step
    atexit.register(log)
    print("ROUND C++ driver + DFlash accept/reject enabled", flush=True)
