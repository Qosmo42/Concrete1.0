"""ClobrLM v1.2.0 (Made by Clobr) — 2T NVMe-Native Apple Silicon Architecture: MTLIOCommandQueue Hardware DMA, CLBWv05 Shards, Clobr-Reflex Speculator, Sticky Domain Pods, O(sqrt(N)) Fact Bank, Latent-KV Sparse MoE & Mid-Thought <clir>."""
from .clir import ClobrVM, ClobrVMError
from .clir_interceptor import ClobrMidThoughtInterceptor, attempt_one_turn_clir_repair
from .hslq_metal import (
    HAS_MLX_METAL,
    MAGIC_V4,
    PAGE_ALIGN,
    ClobrBitplanePageV4,
    ClobrLoadedPage,
    compute_sqnr_db,
    dual_rotate_weights_np,
    fused_qknorm_rope_mlx,
    fwht_np,
    mmap_load_clbw_v4_page,
    quantize_e8_coset_split,
    write_clbw_v4_shard,
)
from .metal_io_dma import (
    MAGIC_V5,
    DMATicket,
    MetalIORingEngine,
    benchmark_mtlio_ring_vs_cold_pages,
    decode_clbw_v5_buffer,
    load_clbw_v5_via_dma,
    write_clbw_v5_raw_shard,
)
from .native_lm import (
    ClobrLMConfig,
    ClobrLMExpertPager,
    ClobrLMLatentAttention,
    ClobrLMModel,
    ClobrLMReasoningHead,
    ClobrLMSeal,
    ClobrLMStripedMoE,
)
from .pod_cartridge import (
    Clobr2THierarchySpec,
    ClobrProductKeyFactBank,
    ClobrStickyPodBank,
)
from .pretrain_forge import (
    ClobrLMPretrainer,
    PretrainStepReport,
    UMABudgetError,
    build_clir_reasoning_pretrain_batches,
)
from .reflex_speculator import (
    Clobr2TCartridgeBackbone,
    ClobrLatentRecurrenceStem,
    ClobrReflexEngine,
    SpeculativeDecodeReport,
    benchmark_v11_2t_nvme_architecture,
)

from .clobrshield import (
    SUITE_P256,
    SUITE_X25519,
    ClobrPinnedSecretBuffer,
    ClobrShieldClient,
    ClobrShieldClientStream,
    ClobrShieldNode,
    ClobrShieldSession,
    ClobrZeroAccessVault,
    benchmark_clobrshield_throughput,
)
from .confidential_chat_ui import CONFIDENTIAL_CHAT_HTML

__project__ = "ClobrLM" 
__maker__ = "Clobr"
__version__ = "1.2.0"
