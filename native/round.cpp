// SPDX-License-Identifier: AGPL-3.0-only
// Single-sequence DFlash driver for Glimmer. The cache and sampler remain owned
// by ExLlama. All length and rollback decisions below are made in accepted tokens.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <pybind11/pybind11.h>
#include <algorithm>
#include <stdexcept>
namespace py = pybind11;
using P = py::object;
static long long rounds, staged_windows, greedy_windows, verified, accepted, rolled;
static int integer(P v) {
    return v.cast<int>();
}
static void add(P o, const char* k, int n) {
    o.attr(k) = integer(o.attr(k)) + n;
}
static bool yes(P o) {
    int value = PyObject_IsTrue(o.ptr());
    if (value < 0)
        throw py::error_already_set();
    return value != 0;
}
static P at(P x, int i) {
    return x[py::int_(i)];
}
static P col(P t, int i) {
    return t.attr("narrow")(1, i, 1);
}
static py::list iterate(P gen, P job, int width) {
    py::list results;
    gen.attr("prefill_cooldown_left") = 0;
    job.attr("prefill")(results, py::none());
    if (!gen.attr("recurrent_cache").is_none())
        gen.attr("recurrent_checkpoint")();
    gen.attr("_mtp_stepped") = false;
    P proposals = gen.attr("iterate_draftmodel_dflash_gen")(results, width);
    gen.attr("iterate_gen")(results, proposals);
    ++rounds;
    return results;
}
// The generic path preserves job-specific per-position samplers. For a plain
// greedy job, a single CUDA argmax over [1,W,V] and a pinned copy replace W launches.
static py::list stage(P job, P logits, P dest, int w, bool greedy) {
    py::list staged;
    P recv = job.attr("receive_logits");
    if (greedy) {
        P draw = job.attr("rng").attr("randint");
        for (int i = 0; i < w; i++)
            draw(0, 4294967295ULL);
        P ids = job.attr("sampler").attr("forward")(logits, py::none(), 0,
                                                    job.attr("generator").attr("tokenizer"));
        dest.attr("copy_")(ids, true);
        for (int i = 0; i < w; i++)
            staged.append(py::make_tuple(
                py::make_tuple(col(dest, i), py::none(), py::none(), py::none()), false));
        ++greedy_windows;
    } else {
        for (int i = 0; i < w; i++) {
            py::tuple sampled = recv(col(logits, i)).cast<py::tuple>();
            P token = sampled[0];
            if (yes(token.attr("is_cuda")) && integer(token.attr("numel")()) == 1) {
                P slot = col(dest, i);
                slot.attr("copy_")(token.attr("view")(1, 1), true);
                sampled = py::make_tuple(slot, sampled[1], sampled[2], sampled[3]);
            }
            staged.append(py::make_tuple(sampled, false));
        }
    }
    ++staged_windows;
    return staged;
}
static void rollback(P job, P states, int j, int n, int page_size) {
    if (!n)
        return;
    add(job, "rejected_draft_tokens", n);
    if (!states.is_none())
        at(states, j).attr("rewind")(n);
    for (auto item : job.attr("sequences")) {
        auto seq = py::reinterpret_borrow<P>(item);
        int kv = integer(seq.attr("kv_position"));
        for (int rem = n; rem;) {
            P page = at(seq.attr("allocated_pages"), (kv + rem - 1) / page_size);
            int pos = integer(page.attr("kv_position"));
            int count = std::min(rem, pos);
            if (count <= 0)
                throw std::runtime_error("DFlash cache rewind made no progress");
            page.attr("kv_position") = pos - count;
            rem -= count;
        }
    }
    rolled += n;
}
static py::tuple verify(P job, P logits, P staging, P draft, int j, int w, P states, int page_size,
                        py::list results, py::list queued, py::list completed, py::set rewound) {
    if (w < 2 || w > 16 || py::len(staging) != size_t(w))
        throw std::runtime_error("Unexpected verification width");
    int used = 0, keep = 1, reject = 0;
    P tok = py::none(), recv = job.attr("receive_sample");
    P proposed = at(draft, j).attr("tolist")();
    for (int i = 0; i < w; i++) {
        used = i + 1;
        auto sample = at(at(staging, i), 0);
        auto out = recv(col(logits, i), at(sample, 0), at(sample, 1), at(sample, 2), at(sample, 3),
                        results);
        tok = at(out, 1);
        const int tail = w - i - 1;
        if (yes(at(out, 2))) {
            reject = tail;
            rollback(job, states, j, tail, page_size);
            queued.append(job);
            break;
        }
        if (yes(at(out, 0))) {
            if (tail) {
                add(job, "rejected_draft_tokens", tail);
                for (int k = int(py::len(results)) - 1; k >= 0; --k) {
                    auto row = py::reinterpret_borrow<py::dict>(results[k]);
                    if (row.contains("eos") && yes(row["eos"]) && row.contains("job") &&
                        row["job"].ptr() == job.ptr()) {
                        if (row.contains("rejected_draft_tokens"))
                            row["rejected_draft_tokens"] = job.attr("rejected_draft_tokens");
                        break;
                    }
                }
            }
            completed.append(job);
            break;
        }
        if (yes(job.attr("checkpoint_rewound"))) {
            job.attr("checkpoint_rewound") = false;
            rewound.add(py::int_(reinterpret_cast<uintptr_t>(job.ptr())));
            add(job, "rejected_draft_tokens", tail);
            reject = -1;
            break;
        }
        if (tail) {
            const bool boundary = !states.is_none() && yes(job.attr("is_stash_boundary")());
            if (integer(at(proposed, i)) != integer(tok.attr("item")()) || boundary) {
                reject = tail;
                rollback(job, states, j, tail, page_size);
                break;
            }
            add(job, "accepted_draft_tokens", 1);
            ++keep;
            job.attr("prepare_logit_mask")();
            job.attr("prepare_sampling_past_ids")();
        }
    }
    ++verified;
    accepted += keep - 1;
    return py::make_tuple(used, keep, reject, tok);
}
PYBIND11_MODULE(glimmer_round, m) {
    m.def("iterate", &iterate);
    m.def("stage", &stage);
    m.def("verify", &verify);
    m.def("stats", []() {
        return py::make_tuple(rounds, staged_windows, greedy_windows, verified, accepted, rolled);
    });
}
