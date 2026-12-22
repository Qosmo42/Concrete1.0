#include "fused_gn_act_kernel.hpp"

#include <NvInferRuntime.h>

#include <cmath>
#include <cstring>
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
#include <cstdio>
#include <cstdlib>
#endif
#include <limits>
#include <new>

namespace {

using namespace nvinfer1;

constexpr char kName[] = "FusedGNAct";
constexpr char kVersion[] = "1";
constexpr char kNamespace[] = "";
constexpr int32_t kPlain = 0;
constexpr int32_t kFilm = 1;
constexpr int32_t kResidual = 2;
constexpr int32_t kGroups = 8;

#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
enum class LayoutPolicy { kMixed, kLinear, kHwc8, kHwc16, kInputHwc8 };

LayoutPolicy layoutPolicy() noexcept {
    const char* policy = std::getenv("CAN_GN_LAYOUT_POLICY");
    if (policy && std::strcmp(policy, "linear") == 0) {
        return LayoutPolicy::kLinear;
    }
    if (policy && std::strcmp(policy, "input-hwc8") == 0) {
        return LayoutPolicy::kInputHwc8;
    }
    if (policy && std::strcmp(policy, "hwc8") == 0) {
        return LayoutPolicy::kHwc8;
    }
    if (policy && std::strcmp(policy, "hwc16") == 0) {
        return LayoutPolicy::kHwc16;
    }
    return LayoutPolicy::kMixed;
}

bool activationFormat(TensorFormat format, const Dims& dims, LayoutPolicy policy) noexcept {
    if (dims.nbDims != 4 || policy == LayoutPolicy::kLinear) {
        return format == TensorFormat::kLINEAR;
    }
    if (policy == LayoutPolicy::kHwc8) {
        return format == TensorFormat::kHWC8;
    }
    if (policy == LayoutPolicy::kHwc16) {
        return format == TensorFormat::kHWC16 && dims.d[1] > 0 && dims.d[1] % 16 == 0;
    }
    return format == TensorFormat::kLINEAR || format == TensorFormat::kHWC8
        || (format == TensorFormat::kHWC16 && dims.d[1] > 0 && dims.d[1] % 16 == 0);
}

const char* layoutName(TensorFormat format) noexcept {
    switch (format) {
    case TensorFormat::kLINEAR: return "LINEAR";
    case TensorFormat::kHWC8: return "HWC8";
    case TensorFormat::kHWC16: return "HWC16";
    default: return "unknown";
    }
}
#endif

bool sameShape(const Dims& a, const Dims& b) noexcept {
    if (a.nbDims != b.nbDims) {
        return false;
    }
    for (int i = 0; i < a.nbDims; ++i) {
        if (a.d[i] != b.d[i]) {
            return false;
        }
    }
    return true;
}

bool channelVector(const Dims& dims, int64_t channels) noexcept {
    int64_t volume = 1;
    for (int i = 0; i < dims.nbDims; ++i) {
        const auto extent = dims.d[i];
        if (extent < 1 || volume > channels / extent) {
            return false;
        }
        volume *= extent;
    }
    return volume == channels;
}

class FusedGNAct final : public IPluginV3, public IPluginV3OneCore,
                         public IPluginV3OneBuild, public IPluginV3OneRuntime {
public:
    FusedGNAct(int32_t mode, float epsilon) noexcept
        : mode_(mode), epsilon_(epsilon),
          fields_{{"mode", &mode_, PluginFieldType::kINT32, 1},
                  {"epsilon", &epsilon_, PluginFieldType::kFLOAT32, 1}},
          collection_{2, fields_} {}

    IPluginCapability* getCapabilityInterface(PluginCapabilityType type) noexcept override {
        switch (type) {
        case PluginCapabilityType::kCORE:
            return static_cast<IPluginV3OneCore*>(this);
        case PluginCapabilityType::kBUILD:
            return static_cast<IPluginV3OneBuild*>(this);
        case PluginCapabilityType::kRUNTIME:
            return static_cast<IPluginV3OneRuntime*>(this);
        }
        return nullptr;
    }

    IPluginV3* clone() noexcept override {
        return new (std::nothrow) FusedGNAct{mode_, epsilon_};
    }

    const char* getPluginName() const noexcept override { return kName; }
    const char* getPluginVersion() const noexcept override { return kVersion; }
    const char* getPluginNamespace() const noexcept override { return kNamespace; }
    int32_t getNbOutputs() const noexcept override { return 1; }

    int32_t getOutputDataTypes(DataType* outputTypes, int32_t nbOutputs,
                               const DataType* inputTypes, int32_t nbInputs) const noexcept override {
        if (nbInputs != inputCount() || nbOutputs != 1) {
            return 1;
        }
        outputTypes[0] = inputTypes[0];
        return 0;
    }

    int32_t getOutputShapes(const DimsExprs* inputs, int32_t nbInputs, const DimsExprs*,
                            int32_t nbShapeInputs, DimsExprs* outputs, int32_t nbOutputs,
                            IExprBuilder&) noexcept override {
        if (nbInputs != inputCount() || nbOutputs != 1 || nbShapeInputs != 0) {
            return 1;
        }
        outputs[0] = inputs[0];
        return 0;
    }

    bool supportsFormatCombination(int32_t pos, const DynamicPluginTensorDesc* inOut,
                                   int32_t nbInputs, int32_t nbOutputs) noexcept override {
        if (nbInputs != inputCount() || nbOutputs != 1 || pos < 0 || pos > nbInputs) {
            return false;
        }
        const auto& current = inOut[pos].desc;
        if (current.type != DataType::kHALF) {
            return false;
        }
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
        if (pos == 0 || pos == nbInputs || (mode_ == kResidual && pos == 3)) {
            auto policy = layoutPolicy_;
            if (policy == LayoutPolicy::kInputHwc8) {
                policy = pos == 0 ? LayoutPolicy::kHwc8 : LayoutPolicy::kMixed;
            }
            return activationFormat(current.format, current.dims, policy);
        }
#else
        if (pos == 0) {
            return current.format == TensorFormat::kLINEAR
                || (current.dims.nbDims == 4 && current.format == TensorFormat::kHWC8);
        }
        if (pos == nbInputs || (mode_ == kResidual && pos == 3)) {
            return current.format == inOut[0].desc.format;
        }
#endif
        return current.format == TensorFormat::kLINEAR;
    }

    int32_t configurePlugin(const DynamicPluginTensorDesc* inputs, int32_t nbInputs,
                            const DynamicPluginTensorDesc* outputs, int32_t nbOutputs) noexcept override {
        if (nbInputs != inputCount() || nbOutputs != 1) {
            return 1;
        }
        Dims minInputs[5];
        Dims maxInputs[5];
        for (int i = 0; i < nbInputs; ++i) {
            minInputs[i] = inputs[i].min;
            maxInputs[i] = inputs[i].max;
        }
        return validShapes(minInputs, nbInputs, outputs[0].min)
            && validShapes(maxInputs, nbInputs, outputs[0].max) ? 0 : 1;
    }

    int32_t onShapeChange(const PluginTensorDesc* inputs, int32_t nbInputs,
                          const PluginTensorDesc* outputs, int32_t nbOutputs) noexcept override {
        if (nbInputs != inputCount() || nbOutputs != 1) {
            return 1;
        }
        Dims shapes[5];
        for (int i = 0; i < nbInputs; ++i) {
            shapes[i] = inputs[i].dims;
        }
        if (!validShapes(shapes, nbInputs, outputs[0].dims)) {
            return 1;
        }
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
        if (traceLayouts_ && !reportedLayout_) {
            reportedLayout_ = true;
            std::fprintf(stderr,
                         "FusedGNAct layout mode=%d C=%lld L=%lld x=%s out=%s residual=%s\n",
                         mode_, static_cast<long long>(shapes[0].d[1]),
                         static_cast<long long>(shapes[0].d[2]), layoutName(inputs[0].format),
                         layoutName(outputs[0].format),
                         mode_ == kResidual ? layoutName(inputs[3].format) : "none");
        }
#endif
        return 0;
    }

    int32_t enqueue(const PluginTensorDesc* inputs, const PluginTensorDesc* outputs,
                    const void* const* in, void* const* out, void*, cudaStream_t stream) noexcept override {
        const auto& x = inputs[0];
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
        // HWC8 and HWC16 share physical indexing when C is vector-aligned.
        const int layouts = (x.format != TensorFormat::kLINEAR)
                          | ((outputs[0].format != TensorFormat::kLINEAR) << 1)
                          | ((mode_ == kResidual && inputs[3].format != TensorFormat::kLINEAR) << 2);
#else
        const int layouts = x.format == TensorFormat::kHWC8;
#endif
        return can_fused_gn(in[0], in[1], in[2], mode_ == kPlain ? nullptr : in[3],
                            mode_ == kFilm ? in[4] : nullptr, out[0],
                            static_cast<int>(x.dims.d[1]), static_cast<int>(x.dims.d[2]),
                            mode_, layouts, epsilon_, stream);
    }

    IPluginV3* attachToContext(IPluginResourceContext*) noexcept override { return clone(); }
    const PluginFieldCollection* getFieldsToSerialize() noexcept override { return &collection_; }

private:
    int32_t inputCount() const noexcept {
        switch (mode_) {
        case kFilm:
            return 5;
        case kResidual:
            return 4;
        default:
            return 3;
        }
    }

    bool validShapes(const Dims* inputs, int32_t nbInputs, const Dims& output) const noexcept {
        const auto& x = inputs[0];
        constexpr auto maxInt = std::numeric_limits<int>::max();
        if ((x.nbDims != 3 && x.nbDims != 4) || x.d[0] != 1
            || (x.nbDims == 4 && x.d[3] != 1) || x.d[1] < 1 || x.d[1] % kGroups != 0
            || x.d[2] < 1 || x.d[2] > maxInt || x.d[1] > maxInt / x.d[2]
            || !sameShape(x, output)) {
            return false;
        }
        for (int i = 1; i < nbInputs; ++i) {
            if (mode_ == kResidual && i == 3) {
                return sameShape(x, inputs[i]);
            }
            if (!channelVector(inputs[i], x.d[1])) {
                return false;
            }
        }
        return true;
    }

    const int32_t mode_;
    const float epsilon_;
    const PluginField fields_[2];
    const PluginFieldCollection collection_;
#ifdef CAN_GN_LAYOUT_DIAGNOSTIC
    const LayoutPolicy layoutPolicy_ = layoutPolicy();
    const bool traceLayouts_ = std::getenv("CAN_GN_LAYOUT_TRACE") != nullptr;
    bool reportedLayout_ = false;
#endif
};

class FusedGNActCreator final : public IPluginCreatorV3One {
public:
    const char* getPluginName() const noexcept override { return kName; }
    const char* getPluginVersion() const noexcept override { return kVersion; }
    const char* getPluginNamespace() const noexcept override { return kNamespace; }

    const PluginFieldCollection* getFieldNames() noexcept override {
        static const PluginField fields[] = {{"mode", nullptr, PluginFieldType::kINT32, 1},
                                             {"epsilon", nullptr, PluginFieldType::kFLOAT32, 1}};
        static const PluginFieldCollection collection{2, fields};
        return &collection;
    }

    IPluginV3* createPlugin(const char*, const PluginFieldCollection* collection,
                           TensorRTPhase) noexcept override {
        int32_t mode = -1;
        float epsilon = 0;
        if (!collection) {
            return nullptr;
        }
        for (int i = 0; i < collection->nbFields; ++i) {
            const auto& f = collection->fields[i];
            if (!f.name || !f.data || f.length != 1) {
                return nullptr;
            }
            if (std::strcmp(f.name, "mode") == 0 && f.type == PluginFieldType::kINT32) {
                std::memcpy(&mode, f.data, sizeof(mode));
            } else if (std::strcmp(f.name, "epsilon") == 0 && f.type == PluginFieldType::kFLOAT32) {
                std::memcpy(&epsilon, f.data, sizeof(epsilon));
            }
        }
        if (mode < kPlain || mode > kResidual || !std::isfinite(epsilon) || epsilon <= 0) {
            return nullptr;
        }
        return new (std::nothrow) FusedGNAct{mode, epsilon};
    }
};


REGISTER_TENSORRT_PLUGIN(FusedGNActCreator);

} // namespace

extern "C" void setLoggerFinder(nvinfer1::ILoggerFinder*) {}

extern "C" nvinfer1::IPluginCreatorInterface* const* getCreators(int32_t& count) {
    static FusedGNActCreator creator;
    static nvinfer1::IPluginCreatorInterface* const creators[] = {&creator};
    count = 1;
    return creators;
}
