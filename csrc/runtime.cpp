#include "runtime.hpp"
#include "kernels.hpp"

#include <NvInfer.h>
#include <cuda_runtime_api.h>
#include <nvtx3/nvToolsExt.h>
#include <nlohmann/json.hpp>

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <initializer_list>
#include <memory>
#include <stdexcept>
#include <vector>

namespace can {
namespace {
using Engine = nvinfer1::ICudaEngine;
using Context = nvinfer1::IExecutionContext;
// 一次策略预测做 10 步 DDIM 去噪，每步都调用同一个 U-Net。
constexpr int kSteps = 10;
// 每路相机各有两帧 RGB 图像，形状 [1, 2, 3, 84, 84]，计算元素总数时省略 batch=1。
constexpr int kImage = 2 * 3 * 84 * 84;
// 每条轨迹包含 16 个时间点，每个动作 10 维。样本 x 和预测噪声 eps 的形状相同。
constexpr int kTrajectory = 16 * 10;

// 给各个 TensorRT 端口预留按 256 字节对齐的地址。
struct InputBlock {
    alignas(256) float agentview[kImage]; // 外部固定相机
    alignas(256) float wrist[kImage];     // 腕部相机
    alignas(256) float pos[6];           // 两帧末端位置 [2, 3]
    alignas(256) float quat[8];          // 两帧末端姿态四元数 [2, 4]
    alignas(256) float grip[4];          // 两帧夹爪两指的关节位置 [2, 2]
    int record_denoising_steps;          // 随观测上传，控制本次预测是否保存每步的中间结果
};

// 每个时间步（90、80、…、0）独占一个对齐槽，保证数组中每个 t 都能单独绑定。
struct TimeSlot { alignas(256) std::int64_t t; };
struct Params {
    TimeSlot times[kSteps];
    // 动作反归一化用 (x - offset) / scale，两帧本体状态共用一套 9 维归一化参数。
    float scale[10], offset[10], proprio_scale[9], proprio_offset[9];
};

struct OutputBlock {
    float commands[8 * 7]; // 8 条可执行指令，每条含 3 维位置、3 维轴角和 1 维夹爪指令
    alignas(256) float cond[274]; // 每帧 128 维视觉特征 + 9 维本体状态，两帧拼好后供十步共享
    float eps[kSteps][kTrajectory], // 诊断时保存每一步 U-Net 预测的噪声
          prev[kSteps][kTrajectory]; // 同一步 DDIM 更新后的样本，例如 t=90 时保存 x_80
    // 反归一化后的完整轨迹 [16, 10]，以及取时间片 [1:9] 后的动作 [8, 10]。
    float trajectory[kTrajectory], action[8 * 10];
};

struct SampleBuffer { alignas(256) float values[kTrajectory]; };
// 显存池的第一段，存放推理用的数据。两个引擎的执行工作区另在池内划分。
struct DeviceBlock {
    InputBlock input;
    Params params;
    SampleBuffer x[2]; // 双缓冲，一块读当前样本，另一块写下一步的样本
    alignas(256) float eps[kTrajectory]; // 当前步的噪声，下一次 U-Net 推理会覆盖它
    alignas(256) float rgb[256];         // 两帧纯视觉特征 [2, 128]
    OutputBlock output;
};

// CPU 侧的锁页暂存区，供各次预测复用。
struct HostBlock {
    InputBlock input;
    float noise[kTrajectory]; // 仅在调用方传入固定初始噪声时用于上传 x_T
    OutputBlock output;
};

// 检查 CUDA API 返回的状态。异步任务提交成功后，执行错误仍可能在同步时才报告。
void check(cudaError_t status, const char* operation) {
    if (status != cudaSuccess)
        throw std::runtime_error(std::string(operation) + ": " + cudaGetErrorString(status));
}

// 用 RAII 管理流的生命周期，构造时创建，析构时销毁。
struct Stream {
    cudaStream_t id{};
    Stream() { check(cudaStreamCreateWithFlags(&id, cudaStreamNonBlocking), "create inference stream"); }
    ~Stream() { cudaStreamDestroy(id); }
};

// unique_ptr 默认用 delete 释放这里的 TensorRT 对象。
// CUDA 句柄、显存和锁页内存各有配套的释放 API，通过自定义删除器调用。
struct GraphFree { void operator()(cudaGraph_t graph) const noexcept { cudaGraphDestroy(graph); } };
struct GraphExecFree { void operator()(cudaGraphExec_t exec) const noexcept { cudaGraphExecDestroy(exec); } };
using GraphPtr = std::unique_ptr<CUgraph_st, GraphFree>;
using ExecPtr = std::unique_ptr<CUgraphExec_st, GraphExecFree>;

struct DeviceFree { void operator()(void* p) const noexcept { cudaFree(p); } };
struct PinnedFree { void operator()(void* p) const noexcept { cudaFreeHost(p); } };

// 用 NVTX 在 Nsight 时间线上标出 CPU 代码区间。异步提交的 GPU 工作可能在区间结束后才完成。
struct Range {
    explicit Range(const char* name) { nvtxRangePushA(name); }
    ~Range() { nvtxRangePop(); }
};

// TensorRT 通过这个回调输出日志，这里只打印警告及更严重的消息。
struct Logger : nvinfer1::ILogger {
    void log(Severity severity, const char* message) noexcept override {
        if (severity <= Severity::kWARNING) std::fprintf(stderr, "[TensorRT] %s\n", message);
    }
};

// 读取已编译的 .engine 文件，由 TensorRT 运行时反序列化为推理引擎。
std::unique_ptr<Engine> load_engine(nvinfer1::IRuntime& runtime, const std::string& path) {
    std::ifstream file(path, std::ios::binary | std::ios::ate);
    auto n = file.tellg();
    if (n <= 0) throw std::runtime_error("Unreadable engine: " + path);
    std::vector<char> bytes(static_cast<size_t>(n));
    file.seekg(0);
    if (!file.read(bytes.data(), n)) throw std::runtime_error("Incomplete engine: " + path);
    std::unique_ptr<Engine> engine(runtime.deserializeCudaEngine(bytes.data(), bytes.size()));
    if (!engine) throw std::runtime_error("Engine deserialization failed: " + path);
    return engine;
}

// 给引擎开一个“工作台”（执行上下文），保存这次执行需要的端口绑定等状态。
// kUSER_MANAGED 表示由调用方提供执行工作区，TensorRT 用它存放中间结果。
std::unique_ptr<Context> make_context(Engine& engine, void* work, std::int64_t bytes) {
    std::unique_ptr<Context> context(engine.createExecutionContext(
        nvinfer1::ExecutionContextAllocationStrategy::kUSER_MANAGED));
    if (!context) throw std::runtime_error("Cannot create TensorRT execution context");
    context->setDeviceMemoryV2(work, bytes); // 把切好的这段显存交给上下文当“草稿纸”
    // 引擎保留详细的离线审计信息。推理时关闭 TensorRT 逐层 NVTX 标记，保留自己的区间标记。
    if (!context->setNvtxVerbosity(nvinfer1::ProfilingVerbosity::kNONE))
        throw std::runtime_error("Cannot configure TensorRT NVTX verbosity");
    return context;
}

// 按名字给端口“接线”。先核对引擎的端口要求，全部匹配后再把数据地址绑定到上下文。
void bind(Context& ctx, const char* name, void* data, nvinfer1::TensorIOMode direction,
          std::initializer_list<int> expected, nvinfer1::DataType type = nvinfer1::DataType::kFLOAT) {
    const auto& engine = ctx.getEngine();
    auto dims = engine.getTensorShape(name);
    if (dims.nbDims != static_cast<int>(expected.size()) ||
        !std::equal(expected.begin(), expected.end(), dims.d) ||
        engine.getTensorIOMode(name) != direction || engine.getTensorDataType(name) != type ||
        engine.getTensorFormat(name) != nvinfer1::TensorFormat::kLINEAR ||
        engine.getTensorLocation(name) != nvinfer1::TensorLocation::kDEVICE || // 端口要求数据位于 GPU
        !ctx.setTensorAddress(name, data))
        throw std::runtime_error(std::string("Unexpected engine port or binding: ") + name);
}

// 从目标 C 数组推导长度 N，读取 JSON 数组时检查长度和每个浮点值是否有限。
template<size_t N>
void read_values(const nlohmann::json& meta, const char* key, float (&dest)[N]) {
    const auto& values = meta.at(key);
    if (!values.is_array() || values.size() != N) throw std::runtime_error(std::string("Bad array: ") + key);
    for (size_t i = 0; i < N; ++i) {
        dest[i] = values.at(i).get<float>();
        if (!std::isfinite(dest[i])) throw std::runtime_error(std::string("Nonfinite: ") + key);
    }
}

// 在 CPU 上读取并校验模型配置。构造函数稍后上传返回的 Params。
// 十步 DDIM 的平方根系数单独保存在主机侧的 coeffs 中，启动更新核时按值传入。
Params load_params(const std::string& path, bool external, std::array<gpu::DdimCoefficients, kSteps>& coeffs) {
    std::ifstream file(path);
    if (!file) throw std::runtime_error("Cannot open runtime metadata: " + path);
    const auto meta = nlohmann::json::parse(file);
    if (meta.at("scheduler") != "DDIMScheduler" || meta.at("prediction_type") != "epsilon" ||
        meta.at("eta") != 0.0 || meta.at("clip_sample") != true || meta.at("clip_range") != 1.0 ||
        meta.at("use_clipped_model_output") != false || meta.at("horizon") != 16 ||
        meta.at("action_start") != 1 || meta.at("action_count") != 8 ||
        meta.at("rotation_rep") != "rotation_6d_first_two_rows" || meta.at("timesteps").size() != kSteps)
        throw std::runtime_error("Incompatible Can DDIM-10 metadata: " + path);

    Params params{};
    read_values(meta, "action_scale", params.scale);
    read_values(meta, "action_offset", params.offset);
    for (float scale : params.scale) if (scale == 0) throw std::runtime_error("Zero inverse-action scale");
    if (external) {
        read_values(meta, "proprio_scale", params.proprio_scale);
        read_values(meta, "proprio_offset", params.proprio_offset);
    }
    float alpha[kSteps], prev[kSteps];
    read_values(meta, "alpha_t", alpha);
    read_values(meta, "alpha_prev", prev);
    for (int i = 0; i < kSteps; ++i) {
        const int t = meta.at("timesteps").at(i).get<int>();
        // 逆向去噪按 90 → 80 → … → 0 进行。最后一步用调度器给出的边界值。
        const float next = i+1 < kSteps ? alpha[i+1] : meta.at("final_alpha_cumprod").get<float>();
        if (t != 90-i*10 || alpha[i] <= 0 || alpha[i] > 1 || prev[i] < alpha[i] || prev[i] > 1 ||
            alpha[i] != meta.at("alphas_cumprod").at(t).get<float>() || prev[i] != next)
            throw std::runtime_error("Inconsistent DDIM timestep / alpha table");
        params.times[i].t = t;
        coeffs[i] = {std::sqrt(alpha[i]), std::sqrt(1.f-alpha[i]),
                     std::sqrt(prev[i]), std::sqrt(1.f-prev[i])};
    }
    return params;
}

template <size_t N>
void copy_in(float (&dst)[N], const float* src) { std::memcpy(dst, src, sizeof(dst)); }
template <size_t N>
void copy_out(float* dst, const float (&src)[N]) { std::memcpy(dst, src, sizeof(src)); }

// 把字节数或地址向上取整到 alignment 的整数倍。
size_t aligned(size_t value, size_t alignment) {
    return ((value + alignment - 1) / alignment) * alignment;
}
} // namespace

struct Runtime::Impl {
    Logger logger;
    Stream stream;
    std::unique_ptr<nvinfer1::IRuntime> runtime;
    std::unique_ptr<Engine> vision_engine, unet_engine;
    std::unique_ptr<void, DeviceFree> pool;      // 持有 cudaMalloc 返回的原始地址，负责释放整块显存
    std::unique_ptr<HostBlock, PinnedFree> host; // 持有 CPU 锁页暂存区
    DeviceBlock* device{};                     // 指向池内对齐后的数据区，生命周期由 pool 管理
    std::unique_ptr<Context> vision;           // 视觉引擎只需一个执行上下文
    // 十个去噪上下文共享同一个 U-Net 引擎及其权重，每个上下文保留自己那一步的固定绑定。
    std::array<std::unique_ptr<Context>, kSteps> unets;
    ExecPtr loop_exec; // 实例化后的十步计算图，关闭 CUDA Graph 时为空
    std::array<gpu::DdimCoefficients, kSteps> coefficients{}; // 每步一张 DDIM“配方卡”
    bool external; // 为 true 时，由外部 FP32 CUDA 核归一化本体状态并拼接视觉特征
    std::uint64_t seed = 0, call = 0; // 随机种子和生成初始噪声的调用序号

    Impl(const std::string& vp, const std::string& up, const std::string& mp, bool ext, bool use_graph) : external(ext) {
        auto params = load_params(mp, external, coefficients);
        // 创建一个 TensorRT 运行时，再用它分别加载视觉引擎和 U-Net 引擎。
        runtime.reset(nvinfer1::createInferRuntime(logger));
        if (!runtime) throw std::runtime_error("Failed to create TensorRT runtime");
        vision_engine = load_engine(*runtime, vp);
        unet_engine = load_engine(*runtime, up);
        if (vision_engine->getNbIOTensors() != (external ? 3 : 6) || unet_engine->getNbIOTensors() != 4)
            throw std::runtime_error("Incorrect engine pair for requested proprioception mode");
        if (vision_engine->getNbAuxStreams() || unet_engine->getNbAuxStreams())
            throw std::runtime_error("Single-stream mode requires engines built with maxAuxStreams=0");

        int gpu_id;
        cudaDeviceProp properties{};
        check(cudaGetDevice(&gpu_id), "get GPU");
        check(cudaGetDeviceProperties(&properties, gpu_id), "get GPU alignment");
        // 在 256 字节和设备纹理对齐要求中取较大值，用于划分显存池。
        const size_t alignment = std::max<size_t>(256, properties.textureAlignment);
        const auto vision_bytes = vision_engine->getDeviceMemorySizeV2();
        const auto unet_bytes = unet_engine->getDeviceMemorySizeV2();
        if (vision_bytes < 0 || unet_bytes < 0) throw std::runtime_error("Invalid TensorRT workspace size");
        const size_t work = aligned(sizeof(DeviceBlock), alignment);
        const size_t unet_offset = work + aligned(vision_bytes, alignment);
        void* base{};
        // 一次申请，按对齐后的地址划为三段 [DeviceBlock | 视觉工作区 | U-Net 工作区]。
        // pool 管理三段的生命周期，TensorRT 使用后两段作为“草稿纸”。引擎权重由 TensorRT 另行管理。
        check(cudaMalloc(&base, alignment + unet_offset + unet_bytes), "allocate I/O and context workspaces");
        pool.reset(base);
        auto* ptr = reinterpret_cast<char*>(aligned(reinterpret_cast<std::uintptr_t>(base), alignment));
        device = reinterpret_cast<DeviceBlock*>(ptr);
        vision = make_context(*vision_engine, ptr+work, vision_bytes);
        // 十个 U-Net 上下文在同一条流上顺序执行，使用“草稿纸”的时间错开，因此能共用同一段。
        for (auto& unet : unets)
            unet = make_context(*unet_engine, ptr+unet_offset, unet_bytes);

        // 普通可分页内存做传输时可能需要驱动中转。这里一次申请可复用的 CPU 锁页内存，
        // 便于 GPU 通过 DMA 异步传输。此处同一条流内的拷贝与计算仍按提交顺序执行。
        void* pinned{};
        check(cudaMallocHost(&pinned, sizeof(HostBlock)), "allocate pinned staging buffers");
        host.reset(static_cast<HostBlock*>(pinned));
        std::memset(host.get(), 0, sizeof(HostBlock));
        // 从局部变量 params 一次上传十个时间步和归一化参数，初始化结束前等待拷贝完成。
        check(cudaMemcpyAsync(&device->params, &params, sizeof(params), cudaMemcpyHostToDevice, stream.id),
              "upload constants");
        check(cudaStreamSynchronize(stream.id), "finish initialization");

        using IO = nvinfer1::TensorIOMode;
        // 给视觉引擎“接线”。两种模式都读两路图像，区别在于本体状态由谁归一化和拼接。
        bind(*vision, "agentview_image", device->input.agentview, IO::kINPUT, {1,2,3,84,84});
        bind(*vision, "robot0_eye_in_hand_image", device->input.wrist, IO::kINPUT, {1,2,3,84,84});
        if (external) {
            bind(*vision, "rgb_features", device->rgb, IO::kOUTPUT, {1,2,128});
        } else {
            bind(*vision, "robot0_eef_pos", device->input.pos, IO::kINPUT, {1,2,3});
            bind(*vision, "robot0_eef_quat", device->input.quat, IO::kINPUT, {1,2,4});
            bind(*vision, "robot0_gripper_qpos", device->input.grip, IO::kINPUT, {1,2,2});
            bind(*vision, "global_cond", device->output.cond, IO::kOUTPUT, {1,274});
        }
        // 各步共享 cond 和 eps 的地址，交替读取 x[0]、x[1]，各自绑定一个 INT64 时间步。
        for (int step = 0; step < kSteps; ++step) {
            auto& ctx = *unets[step];
            bind(ctx, "sample", device->x[step % 2].values, IO::kINPUT, {1,16,10});
            bind(ctx, "global_cond", device->output.cond, IO::kINPUT, {1,274});
            bind(ctx, "eps", device->eps, IO::kOUTPUT, {1,16,10});
            bind(ctx, "timestep", &device->params.times[step].t, IO::kINPUT, {1}, nvinfer1::DataType::kINT64);
        }
        // 开启 CUDA Graph 时，在初始化阶段预热、录制并实例化十步去噪图。
        if (use_graph) prepare_graph();
    }

    // 十步去噪的提交“脚本”。直接运行和录图走同一套逻辑。
    void enqueue_steps() {
        auto& d = *device;
        for (int step = 0; step < kSteps; ++step) {
            // U-Net 先预测本步的 eps。DDIM 更新排在同一条流上，CPU 无需在两者之间等待。
            if (!unets[step]->enqueueV3(stream.id)) throw std::runtime_error("Failed to enqueue U-Net");
            // 用本步系数把当前样本更新到另一块缓冲。诊断开关打开时，同时保存 eps 和更新结果。
            check(gpu::ddim_step(d.x[step % 2].values, d.x[(step+1) % 2].values, d.eps, coefficients[step],
                                 &d.input.record_denoising_steps, d.output.eps[step], d.output.prev[step],
                                 stream.id), "update DDIM sample");
        }
    }

    // 把十步“脚本”录成可反复提交的计算图。图固定操作和地址，每次回放读取地址里的新数据。
    void prepare_graph() {
        // 预热时 GPU 用全零样本和条件真正执行十步，完成首次初始化，同时保留随机数序列。
        try {
            check(cudaMemsetAsync(device->x[0].values, 0, sizeof(device->x[0].values), stream.id),
                  "initialize warmup sample");
            check(cudaMemsetAsync(device->output.cond, 0, sizeof(device->output.cond), stream.id),
                  "initialize warmup condition");
            check(cudaMemsetAsync(&device->input.record_denoising_steps, 0, sizeof(int), stream.id),
                  "initialize warmup diagnostic flag");
            enqueue_steps();
            check(cudaStreamSynchronize(stream.id), "complete graph warmup");
        } catch (...) {
            cudaStreamSynchronize(stream.id);
            throw;
        }

        // 正式录制时 CPU 再走一遍提交逻辑，流中的操作被记录为图节点，留到回放时执行。
        cudaGraph_t captured{};
        {
            Range range("ddim_capture");
            check(cudaStreamBeginCapture(stream.id, cudaStreamCaptureModeThreadLocal), "begin DDIM capture");
            try {
                enqueue_steps();
            } catch (...) {
                // 提交异常时也要让流退出捕获状态，并接管可能返回的图以便释放。
                cudaStreamEndCapture(stream.id, &captured);
                GraphPtr discarded(captured);
                throw;
            }
            check(cudaStreamEndCapture(stream.id, &captured), "end DDIM capture");
        }
        GraphPtr graph(captured);
        if (!graph) throw std::runtime_error("CUDA returned a null DDIM graph");
        // 检查“录像”的结构，只接受计算核节点和空节点，拒绝意外录入的拷贝等操作。
        size_t count = 0;
        check(cudaGraphGetNodes(graph.get(), nullptr, &count), "count graph nodes");
        std::vector<cudaGraphNode_t> nodes(count);
        check(cudaGraphGetNodes(graph.get(), nodes.data(), &count), "list DDIM graph nodes");
        size_t kernels = 0;
        for (const auto node : nodes) {
            cudaGraphNodeType type;
            check(cudaGraphNodeGetType(node, &type), "inspect DDIM graph node");
            if (type == cudaGraphNodeTypeKernel) ++kernels;
            else if (type != cudaGraphNodeTypeEmpty)
                throw std::runtime_error("Unexpected non-kernel work in DDIM graph");
        }
        // 每步至少有 U-Net 和 DDIM 各一个核。20 只是数量下限，一次 U-Net 推理实际会启动许多核。
        if (kernels < 2 * kSteps) throw std::runtime_error("DDIM graph has too few kernels");

        // 把捕获到的图实例化为可执行图。局部 graph 离开作用域后，loop_exec 仍可反复回放。
        cudaGraphExec_t exec{};
        check(cudaGraphInstantiate(&exec, graph.get(), 0), "instantiate ten-step DDIM graph");
        loop_exec.reset(exec);
    }

    ~Impl() { cudaStreamSynchronize(stream.id); }

    // 一次预测的完整流程。CUDA Graph 只负责其中的十步去噪。
    void run(const Inputs& in, const float* noise, float* commands, Diagnostics* trace) {
        if (!in.agentview || !in.wrist || !in.pos || !in.quat || !in.grip || !commands ||
            (trace && (!trace->cond || !trace->eps || !trace->prev || !trace->trajectory || !trace->action)))
            throw std::invalid_argument("Null input or output");
        auto& h = *host;
        auto& d = *device;
        // 收料。两路图像和三项本体状态先拷到 CPU 锁页缓冲，再把整个 InputBlock 一次上传。
        h.input.record_denoising_steps = trace != nullptr;
        copy_in(h.input.agentview, in.agentview);
        copy_in(h.input.wrist, in.wrist);
        copy_in(h.input.pos, in.pos);
        copy_in(h.input.quat, in.quat);
        copy_in(h.input.grip, in.grip);
        check(cudaMemcpyAsync(&d.input, &h.input, sizeof(InputBlock), cudaMemcpyHostToDevice, stream.id),
              "upload observations");

        // 备噪声。对账时额外上传固定的 x_T。只有用 cuRAND 在 GPU 上生成噪声时才推进调用序号。
        if (noise) {
            copy_in(h.noise, noise);
            check(cudaMemcpyAsync(d.x[0].values, h.noise, sizeof(h.noise), cudaMemcpyHostToDevice, stream.id), "upload x_T");
        } else {
            check(gpu::noise(d.x[0].values, seed, call++, stream.id), "generate x_T");
        }

        // 视觉编码只做一次。原版直接输出 cond，RGB 版再由 FP32 CUDA 核拼入本体状态。
        if (!vision->enqueueV3(stream.id)) throw std::runtime_error("Failed to enqueue vision encoder");
        if (external)
            check(gpu::fuse_condition(d.rgb, d.input.pos, d.input.quat, d.input.grip, d.params.proprio_scale,
                                      d.params.proprio_offset, d.output.cond, stream.id), "assemble global conditioning");

        // 去噪。图开启时一次提交整段“录像”，关闭时由 CPU 逐步提交相同的计算。
        {
            Range range("ddim_loop");
            if (loop_exec) check(cudaGraphLaunch(loop_exec.get(), stream.id), "launch ten-step DDIM graph");
            else enqueue_steps();
        }

        // 加工。十次交替写入后结果回到 x[0]。反归一化 [16, 10]，取 [1:9]，再将 6D 旋转转为轴角。
        check(gpu::postprocess(d.x[kSteps % 2].values, d.params.scale, d.params.offset, d.output.trajectory, d.output.action,
                              d.output.commands, stream.id), "postprocess actions");

        // 取货。常规路径只回传 8 条 7 维指令（56 个 float，共 224 字节），诊断路径回传整个输出块。
        if (trace)
            check(cudaMemcpyAsync(&h.output, &d.output, sizeof(OutputBlock), cudaMemcpyDeviceToHost, stream.id),
                  "download diagnostics");
        else
            check(cudaMemcpyAsync(h.output.commands, d.output.commands, sizeof(h.output.commands),
                                  cudaMemcpyDeviceToHost, stream.id), "download commands");
        // 等待流内计算和回传完成后，CPU 才能读取指令并检查 NaN / Inf。
        check(cudaStreamSynchronize(stream.id), "finish prediction");
        for (float v : h.output.commands)
            if (!std::isfinite(v)) throw std::runtime_error("Nonfinite absolute command or degenerate rotation");
        copy_out(commands, h.output.commands);
        if (trace) {
            copy_out(trace->cond, h.output.cond);
            std::memcpy(trace->eps, h.output.eps, sizeof(h.output.eps));
            std::memcpy(trace->prev, h.output.prev, sizeof(h.output.prev));
            copy_out(trace->trajectory, h.output.trajectory);
            copy_out(trace->action, h.output.action);
        }
    }
};

Runtime::Runtime(const std::string& vp, const std::string& up, const std::string& mp, bool external)
    : Runtime(vp, up, mp, external, false) {}
Runtime::Runtime(const std::string& vp, const std::string& up, const std::string& mp, bool external, bool cuda_graph)
    : impl_(std::make_unique<Impl>(vp, up, mp, external, cuda_graph)) {}
Runtime::~Runtime() = default;
void Runtime::reseed(std::uint64_t seed) { impl_->seed = seed; impl_->call = 0; }
void Runtime::predict(const Inputs& in, const float* fixed_noise, float* env_action, Diagnostics* trace) {
    try {
        impl_->run(in, fixed_noise, env_action, trace);
    } catch (...) {
        // 提交到一半出错时，GPU 可能还在读锁页缓冲。等已提交的操作结束，再让调用方复用它。
        cudaStreamSynchronize(impl_->stream.id);
        throw;
    }
}
} // namespace can
