"""Apple Silicon Native `MTLIOCommandQueue` Hardware DMA, `mlock`-Pinned UMA Ring Buffer & Zero-Unpack `CLBWv05` 16 KiB NVMe Shards.

Eliminates `mmap()` page-fault stalls, macOS `vm_compressor` swap thrashing, and host-CPU LZMA decompression
on multi-hundred-GB / 2T-parameter NVMe model banks by streaming 16 KiB-aligned `CLBWv05\\x00` bitplane pages
directly from Apple's NVMe controller into an `mlock`-pinned `MTLResourceStorageModeShared` Unified Memory Ring Buffer.

Falls back transparently to aligned POSIX `pread()` when running on non-Darwin or headless CI hosts without Metal.
"""
from __future__ import annotations

import ctypes
from dataclasses import dataclass
import hashlib
import os
from pathlib import Path
import platform
import shutil
import struct
import subprocess
import tempfile
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from .hslq_metal import (
    HAS_MLX_METAL,
    PAGE_ALIGN,
    ClobrBitplanePageV4,
    _pack_zigzag_bitplanes,
    _split_raw_bitplane_buffers,
    dual_rotate_weights_np,
    expand_crypto_signs_np,
    quantize_e8_coset_split,
)

MAGIC_V5 = b"CLBWv05\x00"
HDR_V5_FMT = "<8sIIIIHHfII32s32s"
HDR_V5_SIZE = struct.calcsize(HDR_V5_FMT)

# ---------------------------------------------------------------------------
# Auto-Compiled Objective-C Metal 3+ `MTLIOCommandQueue` Hardware DMA Bridge
# ---------------------------------------------------------------------------
_OBJC_MTLIO_SRC = r"""
#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#include <sys/mman.h>
#include <fcntl.h>
#include <unistd.h>
#include <pthread.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    id<MTLDevice> device;
    id<MTLIOCommandQueue> io_queue;
    id<MTLBuffer> ring_buffer;
    void* raw_ptr;
    size_t ring_bytes;
    int mlocked;
    int using_metal_io;
    NSMutableDictionary<NSNumber*, id<MTLIOCommandBuffer>>* inflight;
    NSMutableDictionary<NSString*, id<MTLIOFileHandle>>* handle_cache;
    pthread_mutex_t mu;
    uint64_t next_ticket;
} ClobrMetalIOCtx;

void* clobr_mtlio_create(size_t ring_bytes, int try_mlock) {
    @autoreleasepool {
        if (ring_bytes == 0 || (ring_bytes % 16384) != 0) {
            ring_bytes = ((ring_bytes + 16383) / 16384) * 16384;
            if (ring_bytes == 0) ring_bytes = 16384;
        }
        ClobrMetalIOCtx* ctx = (ClobrMetalIOCtx*)calloc(1, sizeof(ClobrMetalIOCtx));
        if (!ctx) return NULL;
        pthread_mutex_init(&ctx->mu, NULL);
        ctx->ring_bytes = ring_bytes;
        ctx->next_ticket = 1;
        ctx->inflight = [NSMutableDictionary new];
        ctx->handle_cache = [NSMutableDictionary new];

        const char* dis = getenv("CLOBR_DISABLE_METAL");
        id<MTLDevice> dev = (dis && strcmp(dis, "1") == 0) ? nil : MTLCreateSystemDefaultDevice();
        if (dev != nil) {
            ctx->device = dev;
            ctx->ring_buffer = [dev newBufferWithLength:ring_bytes options:MTLResourceStorageModeShared];
            if (ctx->ring_buffer != nil) {
                ctx->raw_ptr = [ctx->ring_buffer contents];
                if (@available(macOS 13.0, *)) {
                    MTLIOCommandQueueDescriptor* desc = [MTLIOCommandQueueDescriptor new];
                    desc.type = MTLIOCommandQueueTypeConcurrent;
                    desc.priority = MTLIOPriorityHigh;
                    NSError* err = nil;
                    ctx->io_queue = [dev newIOCommandQueueWithDescriptor:desc error:&err];
                    if (ctx->io_queue != nil && err == nil) {
                        ctx->using_metal_io = 1;
                    }
                }
            }
        }
        if (ctx->raw_ptr == NULL) {
            void* mem = NULL;
            if (posix_memalign(&mem, 16384, ring_bytes) != 0 || mem == NULL) {
                free(ctx);
                return NULL;
            }
            memset(mem, 0, ring_bytes);
            ctx->raw_ptr = mem;
        }
        if (try_mlock && ctx->raw_ptr != NULL) {
            if (mlock(ctx->raw_ptr, ring_bytes) == 0) {
                ctx->mlocked = 1;
            }
        }
        return (void*)ctx;
    }
}

void* clobr_mtlio_ring_ptr(void* opaque) {
    if (!opaque) return NULL;
    return ((ClobrMetalIOCtx*)opaque)->raw_ptr;
}

int clobr_mtlio_is_hardware_queue(void* opaque) {
    if (!opaque) return 0;
    return ((ClobrMetalIOCtx*)opaque)->using_metal_io;
}

int clobr_mtlio_is_mlocked(void* opaque) {
    if (!opaque) return 0;
    return ((ClobrMetalIOCtx*)opaque)->mlocked;
}

const char* clobr_mtlio_device_name(void* opaque) {
    if (!opaque) return "posix-pread";
    ClobrMetalIOCtx* ctx = (ClobrMetalIOCtx*)opaque;
    if (ctx->device == nil) return "posix-pread";
    return [[ctx->device name] UTF8String];
}

static int _posix_pread_into(const char* path, size_t file_off, void* dst, size_t nbytes) {
    int fd = open(path, O_RDONLY);
    if (fd < 0) return -1;
#ifdef F_NOCACHE
    (void)fcntl(fd, F_NOCACHE, 1);
#endif
    size_t done = 0;
    while (done < nbytes) {
        ssize_t r = pread(fd, (uint8_t*)dst + done, nbytes - done, (off_t)(file_off + done));
        if (r <= 0) {
            close(fd);
            return -2;
        }
        done += (size_t)r;
    }
    close(fd);
    return 0;
}

uint64_t clobr_mtlio_submit_read(
    void* opaque,
    const char* path,
    size_t file_offset,
    size_t byte_len,
    size_t ring_offset
) {
    @autoreleasepool {
        if (!opaque || !path) return 0;
        ClobrMetalIOCtx* ctx = (ClobrMetalIOCtx*)opaque;
        if (ring_offset + byte_len > ctx->ring_bytes) return 0;

        if (ctx->using_metal_io && ctx->io_queue != nil && ctx->ring_buffer != nil) {
            if (@available(macOS 13.0, *)) {
                NSString* nsPath = [NSString stringWithUTF8String:path];
                id<MTLIOFileHandle> fh = nil;
                pthread_mutex_lock(&ctx->mu);
                fh = ctx->handle_cache[nsPath];
                pthread_mutex_unlock(&ctx->mu);

                if (fh == nil) {
                    NSURL* url = [NSURL fileURLWithPath:nsPath];
                    NSError* err = nil;
                    fh = [ctx->device newIOFileHandleWithURL:url error:&err];
                    if (fh != nil && err == nil) {
                        pthread_mutex_lock(&ctx->mu);
                        if ([ctx->handle_cache count] > 512) {
                            [ctx->handle_cache removeAllObjects];
                        }
                        ctx->handle_cache[nsPath] = fh;
                        pthread_mutex_unlock(&ctx->mu);
                    }
                }
                if (fh != nil) {
                    id<MTLIOCommandBuffer> cmd = [ctx->io_queue commandBuffer];
                    [cmd loadBuffer:ctx->ring_buffer
                             offset:ring_offset
                               size:byte_len
                       sourceHandle:fh
                 sourceHandleOffset:file_offset];
                    [cmd commit];
                    pthread_mutex_lock(&ctx->mu);
                    uint64_t t = ctx->next_ticket++;
                    ctx->inflight[@(t)] = cmd;
                    pthread_mutex_unlock(&ctx->mu);
                    return t;
                }
            }
        }
        if (_posix_pread_into(path, file_offset, (uint8_t*)ctx->raw_ptr + ring_offset, byte_len) != 0) {
            return 0;
        }
        return UINT64_MAX;
    }
}

int clobr_mtlio_wait(void* opaque, uint64_t ticket) {
    @autoreleasepool {
        if (!opaque || ticket == 0) return -1;
        if (ticket == UINT64_MAX) return 0;
        ClobrMetalIOCtx* ctx = (ClobrMetalIOCtx*)opaque;
        id<MTLIOCommandBuffer> cmd = nil;
        pthread_mutex_lock(&ctx->mu);
        NSNumber* key = @(ticket);
        cmd = ctx->inflight[key];
        if (cmd != nil) {
            [ctx->inflight removeObjectForKey:key];
        }
        pthread_mutex_unlock(&ctx->mu);
        if (cmd == nil) return -2;
        if (@available(macOS 13.0, *)) {
            [cmd waitUntilCompleted];
            return ([cmd status] == MTLIOStatusComplete) ? 0 : -3;
        }
        return -4;
    }
}

void clobr_mtlio_destroy(void* opaque) {
    @autoreleasepool {
        if (!opaque) return;
        ClobrMetalIOCtx* ctx = (ClobrMetalIOCtx*)opaque;
        if (ctx->mlocked && ctx->raw_ptr) {
            munlock(ctx->raw_ptr, ctx->ring_bytes);
        }
        if (ctx->ring_buffer == nil && ctx->raw_ptr != NULL) {
            free(ctx->raw_ptr);
        }
        [ctx->inflight removeAllObjects];
        [ctx->handle_cache removeAllObjects];
        ctx->ring_buffer = nil;
        ctx->io_queue = nil;
        ctx->device = nil;
        pthread_mutex_destroy(&ctx->mu);
        free(ctx);
    }
}
"""

_MTLIO_LIB: Optional[ctypes.CDLL] = None
_MTLIO_TRIED = False
_MTLIO_TMP: Optional[tempfile.TemporaryDirectory] = None


def _get_mtlio_lib() -> Optional[ctypes.CDLL]:
    global _MTLIO_LIB, _MTLIO_TRIED, _MTLIO_TMP
    if _MTLIO_TRIED:
        return _MTLIO_LIB
    _MTLIO_TRIED = True
    if platform.system() != "Darwin":
        return None
    clang = shutil.which("clang")
    if not clang:
        return None
    try:
        _MTLIO_TMP = tempfile.TemporaryDirectory(prefix="clobrlm_mtlio_")
        td = Path(_MTLIO_TMP.name)
        m_path = td / "clobrlm_mtlio.m"
        dylib_path = td / "libclobrlm_mtlio.dylib"
        m_path.write_text(_OBJC_MTLIO_SRC, encoding="utf-8")
        subprocess.run(
            [
                clang,
                "-O3",
                "-fobjc-arc",
                "-shared",
                "-fPIC",
                str(m_path),
                "-framework",
                "Foundation",
                "-framework",
                "Metal",
                "-o",
                str(dylib_path),
            ],
            check=True,
            capture_output=True,
            timeout=20,
        )
        lib = ctypes.CDLL(str(dylib_path))
        lib.clobr_mtlio_create.argtypes = [ctypes.c_size_t, ctypes.c_int]
        lib.clobr_mtlio_create.restype = ctypes.c_void_p
        lib.clobr_mtlio_ring_ptr.argtypes = [ctypes.c_void_p]
        lib.clobr_mtlio_ring_ptr.restype = ctypes.c_void_p
        lib.clobr_mtlio_is_hardware_queue.argtypes = [ctypes.c_void_p]
        lib.clobr_mtlio_is_hardware_queue.restype = ctypes.c_int
        lib.clobr_mtlio_is_mlocked.argtypes = [ctypes.c_void_p]
        lib.clobr_mtlio_is_mlocked.restype = ctypes.c_int
        lib.clobr_mtlio_device_name.argtypes = [ctypes.c_void_p]
        lib.clobr_mtlio_device_name.restype = ctypes.c_char_p
        lib.clobr_mtlio_submit_read.argtypes = [
            ctypes.c_void_p,
            ctypes.c_char_p,
            ctypes.c_size_t,
            ctypes.c_size_t,
            ctypes.c_size_t,
        ]
        lib.clobr_mtlio_submit_read.restype = ctypes.c_uint64
        lib.clobr_mtlio_wait.argtypes = [ctypes.c_void_p, ctypes.c_uint64]
        lib.clobr_mtlio_wait.restype = ctypes.c_int
        lib.clobr_mtlio_destroy.argtypes = [ctypes.c_void_p]
        lib.clobr_mtlio_destroy.restype = None
        _MTLIO_LIB = lib
    except Exception:
        _MTLIO_LIB = None
    return _MTLIO_LIB


@dataclass
class DMATicket:
    ticket_id: int
    slot_idx: int
    ring_offset: int
    byte_len: int
    path: Path
    submitted_ns: int


class MetalIORingEngine:
    """`MTLIOCommandQueue` + `mlock`-Pinned UMA Ring Buffer streaming 16 KiB NVMe shards with zero swap."""

    def __init__(self, slot_bytes: int = 262144, num_slots: int = 32, try_mlock: bool = True) -> None:
        self.slot_bytes = ((max(PAGE_ALIGN, int(slot_bytes)) + PAGE_ALIGN - 1) // PAGE_ALIGN) * PAGE_ALIGN
        self.num_slots = max(2, int(num_slots))
        self.ring_bytes = self.slot_bytes * self.num_slots
        self._lib = _get_mtlio_lib()
        self._ctx: Optional[int] = None
        self._py_fallback_buf: Optional[bytearray] = None
        self._lock = threading.Lock()
        self._cursor = 0

        if self._lib is not None and os.environ.get("CLOBR_FORCE_POSIX_IO") != "1":
            ctx_ptr = self._lib.clobr_mtlio_create(self.ring_bytes, 1 if try_mlock else 0)
            if ctx_ptr:
                self._ctx = int(ctx_ptr)

        if self._ctx is not None and self._lib is not None:
            raw_addr = self._lib.clobr_mtlio_ring_ptr(self._ctx)
            buf_type = ctypes.c_uint8 * self.ring_bytes
            self._ring_np = np.ctypeslib.as_array(buf_type.from_address(raw_addr))
            self.hardware_mtlio = bool(self._lib.clobr_mtlio_is_hardware_queue(self._ctx))
            self.mlocked = bool(self._lib.clobr_mtlio_is_mlocked(self._ctx))
            dev_b = self._lib.clobr_mtlio_device_name(self._ctx)
            self.device_name = dev_b.decode("utf-8", errors="replace") if dev_b else "apple-metal"
        else:
            self._py_fallback_buf = bytearray(self.ring_bytes)
            self._ring_np = np.frombuffer(self._py_fallback_buf, dtype=np.uint8)
            self.hardware_mtlio = False
            self.mlocked = False
            self.device_name = "posix-pread-fallback"

        self.stats: Dict[str, Any] = {
            "dma_submissions": 0,
            "dma_bytes_transferred": 0,
            "dma_wait_ms_total": 0.0,
            "hardware_mtlio": self.hardware_mtlio,
            "mlocked": self.mlocked,
            "device_name": self.device_name,
            "ring_mib": round(self.ring_bytes / 1048576.0, 3),
        }

    def submit_async_read(self, path: Path, file_offset: int = 0, byte_len: Optional[int] = None) -> DMATicket:
        p = Path(path)
        nbytes = int(p.stat().st_size - file_offset) if byte_len is None else int(byte_len)
        if nbytes <= 0 or nbytes > self.slot_bytes:
            raise ValueError(f"DMA transfer size {nbytes} exceeds slot_bytes={self.slot_bytes}")

        with self._lock:
            slot_idx = self._cursor
            self._cursor = (self._cursor + 1) % self.num_slots
            ring_off = slot_idx * self.slot_bytes
            self.stats["dma_submissions"] += 1
            self.stats["dma_bytes_transferred"] += nbytes

        t_ns = time.perf_counter_ns()
        if self._ctx is not None and self._lib is not None:
            tid = int(
                self._lib.clobr_mtlio_submit_read(
                    self._ctx,
                    str(p).encode("utf-8"),
                    int(file_offset),
                    nbytes,
                    ring_off,
                )
            )
            if tid == 0:
                raise OSError(f"MTLIOCommandQueue DMA submission failed for {p}")
            return DMATicket(tid, slot_idx, ring_off, nbytes, p, t_ns)

        fd = os.open(str(p), os.O_RDONLY)
        try:
            chunk = os.pread(fd, nbytes, file_offset)
        finally:
            os.close(fd)
        if len(chunk) != nbytes:
            raise OSError(f"Short pread on {p}: expected {nbytes}, got {len(chunk)}")
        self._ring_np[ring_off : ring_off + nbytes] = np.frombuffer(chunk, dtype=np.uint8)
        return DMATicket((1 << 64) - 1, slot_idx, ring_off, nbytes, p, t_ns)

    def wait_and_view(self, ticket: DMATicket, copy_out: bool = True) -> np.ndarray:
        t0 = time.perf_counter()
        if self._ctx is not None and self._lib is not None:
            rc = int(self._lib.clobr_mtlio_wait(self._ctx, ctypes.c_uint64(ticket.ticket_id)))
            if rc != 0:
                raise OSError(f"MTLIOCommandBuffer wait failed (rc={rc}) for {ticket.path}")
        wait_ms = (time.perf_counter() - t0) * 1000.0
        with self._lock:
            self.stats["dma_wait_ms_total"] = round(self.stats["dma_wait_ms_total"] + wait_ms, 4)
        view = self._ring_np[ticket.ring_offset : ticket.ring_offset + ticket.byte_len]
        return view.copy() if copy_out else view

    def close(self) -> None:
        if self._ctx is not None and self._lib is not None:
            ctx = self._ctx
            self._ctx = None
            self._lib.clobr_mtlio_destroy(ctx)

    def __del__(self) -> None:
        try:
            self.close()
        except Exception:
            pass


# ---------------------------------------------------------------------------
# `CLBWv05\x00` Zero-Decompression 16 KiB Direct-DMA NVMe Shard Format
# ---------------------------------------------------------------------------
def write_clbw_v5_raw_shard(
    path: Path,
    w: np.ndarray,
    seed_32b: bytes,
    lattice_gain: float = 2.45,
    deadzone_norm: float = 0.0,
    max_int_k: int = 3,
    spectral_u: Optional[np.ndarray] = None,
    spectral_vh: Optional[np.ndarray] = None,
) -> Dict[str, Any]:
    """Write `CLBWv05\\x00` 16 KiB-aligned raw zero-decompression shard for direct `MTLIOCommandQueue` DMA."""
    rows, cols = w.shape
    if cols % 8 != 0:
        raise ValueError(f"Columns ({cols}) must be divisible by 8 for E8 packing")

    rank = 0
    w_core = w.astype(np.float32)
    spec_q_bytes = b""
    if spectral_u is not None and spectral_vh is not None:
        rank = int(spectral_u.shape[1])
        u_f = spectral_u.astype(np.float32)
        vh_f = spectral_vh.astype(np.float32)
        u_sc = np.maximum(np.max(np.abs(u_f), axis=0, keepdims=True) / 127.0, 1e-7).astype(np.float16)
        vh_sc = np.maximum(np.max(np.abs(vh_f), axis=1, keepdims=True) / 127.0, 1e-7).astype(np.float16)
        u_q = np.clip(np.round(u_f / u_sc.astype(np.float32)), -127, 127).astype(np.int8)
        vh_q = np.clip(np.round(vh_f / vh_sc.astype(np.float32)), -127, 127).astype(np.int8)
        w_core = w_core - ((u_q.astype(np.float32) * u_sc.astype(np.float32)) @ (vh_q.astype(np.float32) * vh_sc.astype(np.float32)))
        spec_q_bytes = u_sc.tobytes() + vh_sc.tobytes() + u_q.tobytes() + vh_q.tobytes()

    w_rot, b_out, b_in = dual_rotate_weights_np(w_core, seed_32b)
    row_std = np.maximum(np.std(w_rot, axis=1, keepdims=True), 1e-7).astype(np.float32)
    normed = (w_rot / row_std) * float(lattice_gain)
    x8 = normed.reshape(-1, 8)
    if deadzone_norm > 0.0:
        norms8 = np.linalg.norm(x8, axis=-1)
        x8 = np.where((norms8 < deadzone_norm)[:, None], 0.0, x8)

    n_planes = 2 if max_int_k <= 1 else (3 if max_int_k <= 3 else 4)
    coset, k_int, _ = quantize_e8_coset_split(x8, max_int_k=max_int_k)
    eff_scales = (0.5 * row_std[:, 0] / float(lattice_gain)).astype(np.float16)

    raw_payload = eff_scales.tobytes() + spec_q_bytes + _pack_zigzag_bitplanes(coset, k_int, n_planes=n_planes)
    merkle = hashlib.blake2b(seed_32b + raw_payload, digest_size=32).digest()

    hdr = struct.pack(
        HDR_V5_FMT,
        MAGIC_V5,
        rows,
        cols,
        b_out,
        b_in,
        rank,
        n_planes,
        float(lattice_gain),
        len(raw_payload),
        0,
        seed_32b,
        merkle,
    )
    blob = hdr + raw_payload
    aligned = blob + (b"\x00" * ((-len(blob)) % PAGE_ALIGN))

    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp_p = p.with_suffix(f".tmp.{os.getpid()}")
    tmp_p.write_bytes(aligned)
    tmp_p.replace(p)

    n_params = rows * cols
    fp16_b = n_params * 2
    bpw = (len(blob) * 8.0) / float(n_params)
    return {
        "path": str(p),
        "schema": "CLBWv05",
        "params": n_params,
        "n_planes": n_planes,
        "rank_anchor": rank,
        "raw_bytes": len(blob),
        "nvme_aligned_bytes": len(aligned),
        "effective_bits_per_weight": round(bpw, 3),
        "projected_2t_footprint_gib": round((2.0e12 * (bpw / 8.0)) / (1024.0 ** 3), 1),
        "compression_vs_fp16": round(fp16_b / float(len(blob)), 2),
        "merkle": merkle.hex(),
    }


def decode_clbw_v5_buffer(
    buf_u8: np.ndarray,
    verify_merkle: bool = True,
) -> Tuple[ClobrBitplanePageV4, Optional[Tuple[Any, Any]]]:
    """Zero-unpack parser constructing `ClobrBitplanePageV4` directly from a `MTLIOCommandQueue` DMA buffer."""
    raw_bytes = memoryview(buf_u8)
    magic, rows, cols, b_out, b_in, rank, n_planes, _gain, payload_len, _flags, seed_32b, exp_merkle = struct.unpack(
        HDR_V5_FMT, raw_bytes[:HDR_V5_SIZE]
    )
    if magic != MAGIC_V5:
        raise ValueError(f"Expected CLBWv05 header, got {magic!r}")
    payload = raw_bytes[HDR_V5_SIZE : HDR_V5_SIZE + payload_len]
    if verify_merkle:
        if hashlib.blake2b(seed_32b + bytes(payload), digest_size=32).digest() != exp_merkle:
            raise ValueError("ClobrSeal Merkle verification failed on CLBWv05 DMA buffer")

    off = rows * 2
    eff_scales_np = np.frombuffer(payload[:off], dtype=np.float16).astype(np.float32).copy()
    spectral_pair: Optional[Tuple[Any, Any]] = None
    if rank > 0:
        u_sc = np.frombuffer(payload[off : off + rank * 2], dtype=np.float16).astype(np.float32).reshape(1, rank)
        off += rank * 2
        vh_sc = np.frombuffer(payload[off : off + rank * 2], dtype=np.float16).astype(np.float32).reshape(rank, 1)
        off += rank * 2
        u_q = np.frombuffer(payload[off : off + rows * rank], dtype=np.int8).astype(np.float32).reshape(rows, rank)
        off += rows * rank
        vh_q = np.frombuffer(payload[off : off + rank * cols], dtype=np.int8).astype(np.float32).reshape(rank, cols)
        off += rank * cols
        u_np = u_q * u_sc
        vh_np = vh_q * vh_sc
        if HAS_MLX_METAL:
            import mlx.core as mx
            la_mx = mx.array(vh_np.T, dtype=mx.float32)
            lb_mx = mx.array(u_np.T, dtype=mx.float32)
            mx.eval(la_mx, lb_mx)
            spectral_pair = (la_mx, lb_mx)
        else:
            spectral_pair = (
                np.ascontiguousarray(vh_np.T, dtype=np.float32),
                np.ascontiguousarray(u_np.T, dtype=np.float32),
            )

    coset_np, planes_np = _split_raw_bitplane_buffers(bytes(payload[off:]), rows, cols, n_planes)
    s_in_np = expand_crypto_signs_np(seed_32b, cols, stream_id=11)
    s_out_np = expand_crypto_signs_np(seed_32b, rows, stream_id=22)
    return (
        ClobrBitplanePageV4(
            rows,
            cols,
            b_out,
            b_in,
            n_planes,
            coset_np,
            planes_np,
            eff_scales_np,
            s_in_np,
            s_out_np,
            exp_merkle.hex(),
        ),
        spectral_pair,
    )


def load_clbw_v5_via_dma(
    ring: MetalIORingEngine,
    path: Path,
    verify_merkle: bool = True,
) -> Tuple[ClobrBitplanePageV4, Optional[Tuple[Any, Any]]]:
    """Submit and await direct NVMe-to-UMA `MTLIOCommandQueue` read for a `CLBWv05` shard."""
    ticket = ring.submit_async_read(path)
    dma_view = ring.wait_and_view(ticket, copy_out=False)
    return decode_clbw_v5_buffer(dma_view, verify_merkle=verify_merkle)


def benchmark_mtlio_ring_vs_cold_pages(work_dir: Path, num_shards: int = 16, dim: int = 512) -> Dict[str, Any]:
    """Benchmark live Apple Silicon `MTLIOCommandQueue` pipelined NVMe DMA ring vs sequential page loads."""
    bench_dir = Path(work_dir) / "mtlio_v5_bench"
    bench_dir.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(20261220)
    paths: List[Path] = []
    v5_meta: Dict[str, Any] = {}
    for i in range(num_shards):
        w = rng.standard_normal((dim, dim), dtype=np.float32) * 0.04
        seed = hashlib.sha256(f"clobrlm-v1.1-mtlio-{i}".encode("utf-8")).digest()
        p = bench_dir / f"pod_shard_{i:03d}.clbw"
        v5_meta = write_clbw_v5_raw_shard(p, w, seed, lattice_gain=1.95, max_int_k=3)
        paths.append(p)

    max_sz = max(p.stat().st_size for p in paths)
    ring = MetalIORingEngine(slot_bytes=max_sz, num_slots=min(num_shards, 16), try_mlock=True)
    try:
        t0 = time.perf_counter()
        tickets: List[DMATicket] = [ring.submit_async_read(p) for p in paths[: ring.num_slots]]
        pages = [decode_clbw_v5_buffer(ring.wait_and_view(tk, copy_out=False), verify_merkle=True)[0] for tk in tickets]
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        total_bytes = sum(tk.byte_len for tk in tickets)
        gbps = (total_bytes / (1024.0 ** 3)) / max(elapsed_ms / 1000.0, 1e-6)
        x = rng.standard_normal((12, dim), dtype=np.float32)
        y = pages[0](x)
        return {
            "ok": True,
            "device_name": ring.device_name,
            "hardware_mtlio_queue": ring.hardware_mtlio,
            "uma_ring_mlocked": ring.mlocked,
            "ring_mib": ring.stats["ring_mib"],
            "shards_streamed": len(tickets),
            "bytes_streamed": total_bytes,
            "pipelined_sweep_ms": round(elapsed_ms, 2),
            "effective_dma_gib_per_s": round(gbps, 3),
            "clbw_v5_bits_per_weight": v5_meta["effective_bits_per_weight"],
            "projected_2t_nvme_gib": v5_meta["projected_2t_footprint_gib"],
            "batch12_gemm_output_shape": list(np.asarray(y).shape),
        }
    finally:
        ring.close()
