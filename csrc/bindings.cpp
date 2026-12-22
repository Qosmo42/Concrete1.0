#include "runtime.hpp"

#include <pybind11/numpy.h>
#include <pybind11/pybind11.h>

#include <algorithm>
#include <array>
#include <cstdint>
#include <initializer_list>
#include <mutex>
#include <stdexcept>
#include <string>

namespace py = pybind11;

namespace {

using Array = py::array;
using Shape = std::initializer_list<py::ssize_t>;
//检查数组是否符合 C 风格的连续内存布局，如果不符合就直接报错，终止运行
void check(const Array& value, Shape shape, const char* name, bool output = false) {
    if (!value.dtype().is(py::dtype::of<float>()))
        throw py::type_error(std::string(name) + " requires native float32");
    if (!(value.flags() & Array::c_style))
        throw py::value_error(std::string(name) + " must be C-contiguous");
    if (value.ndim() != static_cast<py::ssize_t>(shape.size()) ||
        !std::equal(shape.begin(), shape.end(), value.shape()))
        throw py::value_error(std::string(name) + " has an unexpected shape");
    if (output && !value.writeable())
        throw py::value_error(std::string(name) + " must be writable");
}

const float* input(const Array& a, Shape shape, const char* name) {
    check(a, shape, name);
    return static_cast<const float*>(a.data());
}

float* output(Array& a, Shape shape, const char* name) {
    check(a, shape, name, true);
    return static_cast<float*>(a.mutable_data());
}

can::Inputs inputs(const Array& agentview, const Array& wrist, const Array& pos,
                   const Array& quat, const Array& grip) {
    return {
        input(agentview, {1, 2, 3, 84, 84}, "agentview"),
        input(wrist, {1, 2, 3, 84, 84}, "wrist"),
        input(pos, {1, 2, 3}, "pos"),
        input(quat, {1, 2, 4}, "quat"),
        input(grip, {1, 2, 2}, "grip"),
    };
}

const float* noise(const py::object& value) {
    if (value.is_none()) return nullptr;
    if (!py::isinstance<Array>(value))
        throw py::type_error("x_T must be a NumPy array or None");
    return input(py::reinterpret_borrow<Array>(value), {1, 16, 10}, "x_T");
}

// Each instance owns one stream and mutable buffers. Release the GIL while
// running, but serialize calls (including reseed) on the same instance.
class BoundRuntime {
public:
    BoundRuntime(const std::string& vision, const std::string& unet,
                 const std::string& metadata, bool external_proprio, bool cuda_graph)
        : runtime_(vision, unet, metadata, external_proprio, cuda_graph) {}

    void reseed(std::uint64_t seed) {
        py::gil_scoped_release release;
        std::lock_guard<std::mutex> lock(mutex_);
        runtime_.reseed(seed);
    }

    void predict(const Array& agentview, const Array& wrist, const Array& pos,
                 const Array& quat, const Array& grip, Array& env_action,
                 const py::object& fixed_noise) {
        const auto in = inputs(agentview, wrist, pos, quat, grip);
        auto* out = output(env_action, {8, 7}, "env_action");
        const auto* x = noise(fixed_noise);
        py::gil_scoped_release release;
        std::lock_guard<std::mutex> lock(mutex_);
        runtime_.predict(in, x, out);
    }

    void debug(const Array& agentview, const Array& wrist, const Array& pos,
               const Array& quat, const Array& grip, Array& env_action, Array& cond,
               Array& eps, Array& prev, Array& trajectory, Array& action,
               const py::object& fixed_noise) {
        const auto in = inputs(agentview, wrist, pos, quat, grip);
        auto* out = output(env_action, {8, 7}, "env_action");
        can::Diagnostics diag{
            output(cond, {274}, "global_cond"), output(eps, {10, 16, 10}, "eps"),
            output(prev, {10, 16, 10}, "prev_sample"),
            output(trajectory, {16, 10}, "action_pred"), output(action, {8, 10}, "action")
        };
        const std::array<const Array*, 6> buffers{&env_action, &cond, &eps, &prev, &trajectory, &action};
        for (std::size_t i = 0; i < buffers.size(); ++i) {
            const auto a = reinterpret_cast<std::uintptr_t>(buffers[i]->data());
            for (std::size_t j = 0; j < i; ++j) {
                const auto b = reinterpret_cast<std::uintptr_t>(buffers[j]->data());
                if (a < b + buffers[j]->nbytes() && b < a + buffers[i]->nbytes())
                    throw py::value_error("debug outputs overlap");
            }
        }
        const auto* x = noise(fixed_noise);
        py::gil_scoped_release release;
        std::lock_guard<std::mutex> lock(mutex_);
        runtime_.predict(in, x, out, &diag);
    }

private:
    std::mutex mutex_;
    can::Runtime runtime_;
};

} // namespace

PYBIND11_MODULE(can_native, m) {
    m.doc() = "Synchronous C++17 TensorRT and DDIM runtime for Can.";
    py::class_<BoundRuntime>(m, "Runtime")
        .def(py::init<const std::string&, const std::string&, const std::string&, bool, bool>(),
             py::arg("vision_engine"), py::arg("unet_engine"), py::arg("runtime_meta"),
             py::arg("external_proprio") = false, py::arg("cuda_graph") = false)
        .def("reseed", &BoundRuntime::reseed, py::arg("seed"))
        .def("predict_into", &BoundRuntime::predict,
             py::arg("agentview").noconvert(), py::arg("wrist").noconvert(),
             py::arg("pos").noconvert(), py::arg("quat").noconvert(),//强制要求调用方直接提供符合接口要求的对象(要的是Numpy,而传入的是python列表就会产生多余的拷贝)，禁止 pybind11 为这个参数自动做隐式转换。
             py::arg("grip").noconvert(), py::arg("env_action").noconvert(),
             py::arg("x_T") = py::none())
        .def("debug_into", &BoundRuntime::debug,
             py::arg("agentview").noconvert(), py::arg("wrist").noconvert(),
             py::arg("pos").noconvert(), py::arg("quat").noconvert(),
             py::arg("grip").noconvert(), py::arg("env_action").noconvert(),
             py::arg("global_cond").noconvert(), py::arg("eps").noconvert(),
             py::arg("prev_sample").noconvert(), py::arg("action_pred").noconvert(),
             py::arg("action").noconvert(), py::arg("x_T") = py::none());
}
