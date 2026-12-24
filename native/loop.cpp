// SPDX-License-Identifier: AGPL-3.0-only
// One native target pass per DFlash verification round. PyTorch owns all
// allocations. The caller has already prepared the embedding and per-job cache.
#include <ATen/ATen.h>
#include <c10/cuda/CUDAStream.h>
#include <torch/csrc/utils/pybind.h>
#include <pybind11/stl.h>
#include <vector>
#include <array>
namespace py = pybind11;
using T = at::Tensor;
using Obj = py::object;
extern "C" int launch_pair(void*, int, const float*, float*, void*, const void*, const void*, float,
                           float);

struct Norm {
    Obj weight;
    T tensor;
    float eps;
    Norm(Obj m)
        : weight(m.attr("weight")), tensor(weight.cast<T>()),
          eps(m.attr("rms_norm_eps").cast<float>()) {
        TORCH_CHECK(tensor.is_cuda() && tensor.get_device() == 0 &&
                        tensor.scalar_type() == at::kBFloat16 && tensor.is_contiguous() &&
                        tensor.numel() == 6656,
                    "Expected contiguous Glimmer BF16 norm weight");
    }
};
struct Block {
    Obj att, mlp;
    bool swa, tap;
    Norm a, b, c, d;
    Block(py::tuple desc)
        : att(desc[0]), mlp(desc[1]), swa(desc[2].cast<bool>()), tap(desc[3].cast<bool>()),
          a(desc[4]), b(desc[5]), c(desc[6]), d(desc[7]) {}
};
static void validate(const T& t, int rows, at::ScalarType dtype) {
    TORCH_CHECK(t.is_cuda() && t.get_device() == 0 && t.is_contiguous() && t.dim() == 3 &&
                    t.size(0) == 1 && t.size(1) == rows && t.size(2) == 6656 &&
                    t.scalar_type() == dtype &&
                    (reinterpret_cast<uintptr_t>(t.data_ptr()) & 15) == 0,
                "Invalid Glimmer decode tensor");
}
class Plan {
    std::vector<Block> layers;
    T h, out;
    Obj hp, op, h2, o2, rms;
    bool fused;
    int rows;
    int64_t rounds = 0;
    static void pair(void* s, int n, const T& y, T& x, T& tmp, const Norm* post, const Norm* pre) {
        int err = launch_pair(s, n, post ? y.data_ptr<float>() : nullptr, x.data_ptr<float>(),
                              tmp.data_ptr(), post ? post->tensor.data_ptr() : nullptr,
                              pre ? pre->tensor.data_ptr() : nullptr, post ? post->eps : 0,
                              pre ? pre->eps : 0);
        TORCH_CHECK(!err, "CUDA sandwich normalization error ", err);
    }

  public:
    Plan(py::list desc, Obj halfbuf, Obj floatbuf, Obj fn, bool fuse)
        : h(halfbuf.cast<T>()), out(floatbuf.cast<T>()), hp(halfbuf), op(floatbuf), rms(fn),
          fused(fuse) {
        rows = (int)h.size(1);
        TORCH_CHECK(rows > 0 && rows <= 16 && desc.size() == 52, "Wrong target shape");
        validate(h, rows, at::kHalf);
        validate(out, rows, at::kFloat);
        h2 = hp.attr("view")(rows, 6656);
        o2 = op.attr("view")(rows, 6656);
        for (auto entry : desc)
            layers.emplace_back(py::reinterpret_borrow<py::tuple>(entry));
    }
    // Compare directly to the unmodified wheel on device before enabling fusion.
    void fixture(Obj input) {
        T x = input.cast<T>();
        validate(x, rows, at::kFloat);
        void* s = c10::cuda::getCurrentCUDAStream(0).stream();
        pair(s, rows, out, x, h, &layers[0].b, &layers[0].c);
    }
    int64_t count() const { return rounds; }
    void run(Obj residual, py::dict params, Obj seqlens, Obj bt, int position, Obj positions,
             Obj position_ids, Obj inv_freq, bool use_lora, py::list exports) {
        T x = residual.cast<T>();
        validate(x, rows, at::kFloat);
        void* s = c10::cuda::getCurrentCUDAStream(0).stream();
        Obj x2 = fused ? py::none().cast<Obj>() : residual.attr("view")(rows, 6656);
        if (fused)
            pair(s, rows, out, x, h, nullptr, &layers.front().a);
        for (size_t i = 0; i < layers.size(); ++i) {
            auto& l = layers[i];
            if (!fused)
                rms(x2, l.a.weight, h2, l.a.eps, 1.f, 1.f, false, false, 1);
            Obj att_out;
            if (l.swa) {
                // Prewarmed ExLlama BC_Attention graph on a shared SWA state layout.
                l.att(1, rows, hp, op, seqlens, bt, position, positions, position_ids, inv_freq, 0,
                      0, py::none(), py::none(), py::none(), py::none(), py::none(), use_lora);
                att_out = op;
            } else {
                // Native kernels with upstream paged attention dispatch for dynamic global KV.
                att_out = l.att(hp, params);
            }
            if (fused) {
                T y = l.swa ? out : att_out.cast<T>();
                if (!l.swa)
                    validate(y, rows, at::kFloat);
                pair(s, rows, y, x, h, &l.b, &l.c);
            } else {
                Obj a2 = l.swa ? o2 : att_out.attr("view")(rows, 6656);
                rms(a2, l.b.weight, x2, l.b.eps, 1.f, 1.f, false, true, 1);
                rms(x2, l.c.weight, h2, l.c.eps, 1.f, 1.f, false, false, 1);
            }
            l.mlp(hp, op, use_lora);
            if (fused)
                pair(s, rows, out, x, h, &l.d, i + 1 < layers.size() ? &layers[i + 1].a : nullptr);
            else
                rms(o2, l.d.weight, x2, l.d.eps, 1.f, 1.f, false, true, 1);
            // Retain an independent snapshot for each DFlash hidden-state tap.
            if (l.tap)
                exports.append(py::cast(x.to(at::kHalf).clamp_(-65504., 65504.)));
        }
        rounds++;
    }
};
PYBIND11_MODULE(TORCH_EXTENSION_NAME, m) {
    py::class_<Plan>(m, "Plan")
        .def(py::init<py::list, Obj, Obj, Obj, bool>())
        .def("run", &Plan::run)
        .def("fixture", &Plan::fixture)
        .def("count", &Plan::count);
}
