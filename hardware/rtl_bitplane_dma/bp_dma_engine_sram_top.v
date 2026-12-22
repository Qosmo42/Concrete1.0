// ============================================================================
// bp_dma_engine_sram_top.v
// Integrated 4,096-Block SRAM-Backed BitPlane-DMA Controller (JEDEC HBM3E)
//
// Integrates:
//   1. bp_tau_threshold_unit : 10-bit canonical E5M3 Theorem-1 comparator
//   2. bp_soa_dir_sram_ctrl  : 17.0 KiB 3-bank 12-bit SRAM dir + deadlock-free RCU
//   3. bp_burst_coalescer    : 48-bit JEDEC HBM3E (32-PC, BL8) coalescer
//   4. bp_wave_bucket_sched  : 3-bucket signed-P0 / unsigned-P1,P2 wave feeder
//
// Supports explicit per-plane admission (`cfg_plane_pass_mode`):
//   2'b00: Paired streaming mode (dispatches all active planes of a looked-up block)
//   2'b01: Plane-Major P0 pass (dispatches only P0 slice -> +1 credit, zero P1/P2 deadlock!)
//   2'b10: Plane-Major P1 pass (dispatches only P1 slice if tier>=2 -> +1 credit)
//   2'b11: Plane-Major P2 pass (dispatches only P2 slice if tier==3 -> +1 credit)
// ============================================================================
`timescale 1ns/1ps

module bp_dma_engine_sram_top #(
    parameter BLK_W        = 12,
    parameter SLOT_W       = 12,
    parameter MAX_INFLIGHT = 48,
    parameter ADDR_W       = 48
) (
    input  wire                   clk,
    input  wire                   rst_n,

    // Configuration CSRs (48-bit physical plane bases + 10-bit tau*(K))
    input  wire [ADDR_W-1:0]      cfg_base_p0,
    input  wire [ADDR_W-1:0]      cfg_base_p1,
    input  wire [ADDR_W-1:0]      cfg_base_p2,
    input  wire [9:0]             cfg_tau_k_key,
    input  wire [3:0]             cfg_hyst_margin,
    input  wire [1:0]             cfg_mem_pressure,
    input  wire                   cfg_allow_prune,
    input  wire                   cfg_act_weight_en,
    input  wire [1:0]             cfg_plane_pass_mode, // 00=paired, 01=P0-only, 10=P1-only, 11=P2-only
    input  wire                   cfg_pc_local_en,     // 1 = inverse-XOR PC invariance for tile-local PC
    input  wire [4:0]             cfg_tile_pc_id,

    // Host / Sequencer command port
    input  wire                   host_valid,
    output wire                   host_ready,
    input  wire [2:0]             host_op,
    input  wire [BLK_W-1:0]       host_blk_id,
    input  wire [7:0]             host_exp_in,
    input  wire [7:0]             host_act_scale,
    input  wire                   host_scale_ovf,
    input  wire [1:0]             host_tier_in,
    input  wire                   host_auto_tau,
    input  wire                   host_flush,

    // External 3-Bank Single-Port SRAM Interface (17.0 KiB total = 1.66% of 1 MiB)
    output wire                   exp_sram_ce,
    output wire                   exp_sram_we,
    output wire [BLK_W-1:0]       exp_sram_addr,
    output wire [7:0]             exp_sram_wdata,
    input  wire [7:0]             exp_sram_rdata,

    output wire                   tier_sram_ce,
    output wire                   tier_sram_we,
    output wire [BLK_W-1:0]       tier_sram_addr,
    output wire [1:0]             tier_sram_wdata,
    input  wire [1:0]             tier_sram_rdata,

    output wire                   ptr_sram_ce,
    output wire                   ptr_sram_we,
    output wire [BLK_W-1:0]       ptr_sram_addr,
    output wire [2*SLOT_W-1:0]    ptr_sram_wdata,
    input  wire [2*SLOT_W-1:0]    ptr_sram_rdata,

    // JEDEC HBM3E burst command port (32 PCs, 48-bit physical addr)
    output wire                   hbm_valid,
    input  wire                   hbm_ready,
    input  wire                   hbm_pending_zero,
    output wire [ADDR_W-1:0]      hbm_addr,
    output wire [2:0]             hbm_slice_cnt,
    output wire [1:0]             hbm_plane_id,
    output wire [4:0]             hbm_pc_id,
    output wire [1:0]             hbm_bg_id,
    output wire [1:0]             hbm_bank_id,

    // Homogeneous INT4 systolic array feed port
    output wire                   sa_valid,
    input  wire                   sa_ready,
    input  wire                   sa_commit_ack,
    output wire [15:0]            sa_blk_id,
    output wire [1:0]             sa_plane_id,
    output wire [3:0]             sa_slice_shift,
    output wire                   sa_w_signed,
    output wire [1:0]             sa_midpoint_tier,
    output wire [7:0]             sa_exp_e5m3,
    output wire [7:0]             sa_epoch_id,

    // Status & telemetry
    output wire [7:0]             status_epoch_id,
    output wire [1:0]             status_tier_cap,
    output wire                   status_reclaim_done,
    output wire                   status_rcu_fence_active,
    output wire                   status_ptr_overflow,
    output wire                   status_dirty_dyn_esc,
    output wire                   status_ood_flag,
    output wire                   status_pressure_clamped,
    output wire [9:0]             status_inflight_tx,
    output wire [SLOT_W:0]        status_used_p1,
    output wire [SLOT_W:0]        status_used_p2,
    output wire [31:0]            perf_merged_bursts,
    output wire [31:0]            perf_issued_cmds,
    output wire [31:0]            perf_waves_p0,
    output wire [31:0]            perf_waves_p1,
    output wire [31:0]            perf_waves_p2,
    output wire [31:0]            perf_mode_switches
);
    wire       tau_valid;
    wire [1:0] tau_tier;
    wire       tau_esc;
    wire       tau_rec;

    bp_tau_threshold_unit u_tau (
        .clk               (clk),
        .rst_n             (rst_n),
        .valid_in          (host_valid && host_ready && host_auto_tau),
        .act_weight_en     (cfg_act_weight_en),
        .w_scale_e5m3      (host_exp_in),
        .a_scale_e5m3      (host_act_scale),
        .scale_ovf_in      (host_scale_ovf),
        .cur_tier          (host_tier_in),
        .tau_k_key         (cfg_tau_k_key),
        .hyst_margin       (cfg_hyst_margin),
        .mem_pressure_lvl  (cfg_mem_pressure),
        .allow_tier0_prune (cfg_allow_prune),
        .valid_out         (tau_valid),
        .target_tier       (tau_tier),
        .escalate_req      (tau_esc),
        .reclaim_req       (tau_rec),
        .ood_flag          (status_ood_flag),
        .pressure_clamped  (status_pressure_clamped)
    );

    reg [BLK_W-1:0] auto_blk_d1;
    reg [7:0]       auto_exp_d1;
    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            auto_blk_d1 <= 0;
            auto_exp_d1 <= 0;
        end else if (host_valid && host_ready && host_auto_tau) begin
            auto_blk_d1 <= host_blk_id;
            auto_exp_d1 <= host_exp_in;
        end
    end

    // Pipeline stage between tau unit and SRAM directory controller
    reg             dir_cmd_valid_r;
    reg [2:0]       dir_cmd_op_r;
    reg [BLK_W-1:0] dir_cmd_blk_r;
    reg [7:0]       dir_cmd_exp_r;
    reg [1:0]       dir_cmd_tier_r;
    wire            dir_cmd_ready;
    wire            sched_ready;
    wire            coal_pipe_busy;
    assign host_ready = dir_cmd_ready && sched_ready && !coal_pipe_busy;

    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            dir_cmd_valid_r <= 1'b0;
            dir_cmd_op_r    <= 3'd0;
            dir_cmd_blk_r   <= 0;
            dir_cmd_exp_r   <= 8'd0;
            dir_cmd_tier_r  <= 2'd1;
        end else if (dir_cmd_ready) begin
            dir_cmd_valid_r <= tau_valid ? 1'b1 : (host_valid && !host_auto_tau);
            dir_cmd_op_r    <= tau_valid ? (tau_esc ? 3'b011 : (tau_rec ? 3'b100 : 3'b001)) : host_op;
            dir_cmd_blk_r   <= tau_valid ? auto_blk_d1 : host_blk_id;
            dir_cmd_exp_r   <= tau_valid ? auto_exp_d1 : host_exp_in;
            dir_cmd_tier_r  <= tau_valid ? tau_tier    : host_tier_in;
        end
    end

    wire                  dir_rsp_valid;
    wire [BLK_W-1:0]      dir_rsp_blk;
    wire [7:0]            dir_rsp_exp;
    wire [1:0]            dir_rsp_tier;
    wire [2*SLOT_W-1:0]   dir_rsp_ptr_raw;
    wire                  dir_alloc_ok;
    wire                  coal_empty;
    wire                  sched_empty;

    // Decoupled per-plane dispatch gating (eliminates Plane-Major T3 deadlock!)
    wire is_lookup_rsp = dir_rsp_valid && !dir_alloc_ok && (dir_rsp_tier >= 2'd1);
    wire emit_p0 = is_lookup_rsp && ((cfg_plane_pass_mode == 2'b00) || (cfg_plane_pass_mode == 2'b01));
    wire emit_p1 = is_lookup_rsp && (dir_rsp_tier >= 2'd2) && ((cfg_plane_pass_mode == 2'b00) || (cfg_plane_pass_mode == 2'b10));
    wire emit_p2 = is_lookup_rsp && (dir_rsp_tier == 2'd3) && ((cfg_plane_pass_mode == 2'b00) || (cfg_plane_pass_mode == 2'b11));
    wire [1:0] tx_dispatch_cnt = {1'b0, emit_p0} + {1'b0, emit_p1} + {1'b0, emit_p2};

    bp_soa_dir_sram_ctrl #(
        .BLK_W        (BLK_W),
        .SLOT_W       (SLOT_W),
        .MAX_INFLIGHT (MAX_INFLIGHT)
    ) u_dir (
        .clk                (clk),
        .rst_n              (rst_n),
        .cmd_valid          (dir_cmd_valid_r),
        .cmd_ready          (dir_cmd_ready),
        .cmd_op             (dir_cmd_op_r),
        .cmd_blk_id         (dir_cmd_blk_r),
        .cmd_exp_in         (dir_cmd_exp_r),
        .cmd_target_tier    (dir_cmd_tier_r),
        .coal_empty         (coal_empty),
        .hbm_pending_zero   (hbm_pending_zero),
        .wave_inflight_zero (sched_empty),
        .tx_dispatch_cnt    (tx_dispatch_cnt),
        .tx_commit_dec      (sa_commit_ack),
        .exp_sram_ce        (exp_sram_ce),
        .exp_sram_we        (exp_sram_we),
        .exp_sram_addr      (exp_sram_addr),
        .exp_sram_wdata     (exp_sram_wdata),
        .exp_sram_rdata     (exp_sram_rdata),
        .tier_sram_ce       (tier_sram_ce),
        .tier_sram_we       (tier_sram_we),
        .tier_sram_addr     (tier_sram_addr),
        .tier_sram_wdata    (tier_sram_wdata),
        .tier_sram_rdata    (tier_sram_rdata),
        .ptr_sram_ce        (ptr_sram_ce),
        .ptr_sram_we        (ptr_sram_we),
        .ptr_sram_addr      (ptr_sram_addr),
        .ptr_sram_wdata     (ptr_sram_wdata),
        .ptr_sram_rdata     (ptr_sram_rdata),
        .rsp_valid          (dir_rsp_valid),
        .rsp_blk_id         (dir_rsp_blk),
        .rsp_exp            (dir_rsp_exp),
        .rsp_tier           (dir_rsp_tier),
        .rsp_ptr_raw        (dir_rsp_ptr_raw),
        .rsp_alloc_ok       (dir_alloc_ok),
        .ptr_overflow_err   (status_ptr_overflow),
        .dirty_dyn_esc      (status_dirty_dyn_esc),
        .rsp_reclaim_done   (status_reclaim_done),
        .rcu_fence_active   (status_rcu_fence_active),
        .epoch_id           (status_epoch_id),
        .global_tier_cap    (status_tier_cap),
        .inflight_tx_cnt    (status_inflight_tx),
        .used_p1_slots      (status_used_p1),
        .used_p2_slots      (status_used_p2)
    );

    reg                p0_pipe_v, pend_p1_v, pend_p2_v;
    reg [BLK_W-1:0]    p0_pipe_blk, pend_blk;
    reg [SLOT_W-1:0]   pend_ptr1, pend_ptr2;
    assign coal_pipe_busy = (p0_pipe_v && (pend_p1_v || pend_p2_v)) || (pend_p1_v && pend_p2_v);

    wire coal_ready;
    wire coal_valid = p0_pipe_v ? 1'b1 : (pend_p1_v || pend_p2_v);
    wire [1:0] coal_plane = p0_pipe_v ? 2'd0 : (pend_p1_v ? 2'd1 : 2'd2);
    wire [15:0] coal_blk  = p0_pipe_v
                          ? {{(16-BLK_W){1'b0}}, p0_pipe_blk}
                          : {{(16-BLK_W){1'b0}}, pend_blk};
    wire [15:0] coal_ptr  = p0_pipe_v
                          ? 16'd0
                          : (pend_p1_v ? {{(16-SLOT_W){1'b0}}, pend_ptr1} : {{(16-SLOT_W){1'b0}}, pend_ptr2});

    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            p0_pipe_v <= 1'b0; pend_p1_v <= 1'b0; pend_p2_v <= 1'b0;
            p0_pipe_blk <= 0; pend_blk <= 0; pend_ptr1 <= 0; pend_ptr2 <= 0;
        end else begin
            if (emit_p0 || emit_p1 || emit_p2) begin
                p0_pipe_v   <= emit_p0;
                p0_pipe_blk <= dir_rsp_blk;
                pend_p1_v   <= emit_p1;
                pend_p2_v   <= emit_p2;
                pend_blk    <= dir_rsp_blk;
                pend_ptr1   <= dir_rsp_ptr_raw[SLOT_W-1:0];
                pend_ptr2   <= dir_rsp_ptr_raw[2*SLOT_W-1:SLOT_W];
            end else if (coal_ready) begin
                if (p0_pipe_v)      p0_pipe_v <= 1'b0;
                else if (pend_p1_v) pend_p1_v <= 1'b0;
                else if (pend_p2_v) pend_p2_v <= 1'b0;
            end
        end
    end

    // Automatic partial-descriptor & partial-wave flush on RCU fence (guarantees bounded progress!)
    wire auto_flush = host_flush || status_rcu_fence_active;

    bp_burst_coalescer #(
        .ADDR_W (ADDR_W),
        .BLK_W  (16),
        .PTR_W  (16)
    ) u_coal (
        .clk                (clk),
        .rst_n              (rst_n),
        .base_addr_p0       (cfg_base_p0),
        .base_addr_p1       (cfg_base_p1),
        .base_addr_p2       (cfg_base_p2),
        .cfg_pc_local_en    (cfg_pc_local_en),
        .cfg_tile_pc_id     (cfg_tile_pc_id),
        .req_valid          (coal_valid),
        .req_ready          (coal_ready),
        .req_blk_id         (coal_blk),
        .req_plane_id       (coal_plane),
        .req_slot_ptr       (coal_ptr),
        .req_flush          (auto_flush),
        .hbm_valid          (hbm_valid),
        .hbm_ready          (hbm_ready),
        .hbm_addr           (hbm_addr),
        .hbm_slice_cnt      (hbm_slice_cnt),
        .hbm_plane_id       (hbm_plane_id),
        .hbm_pc_id          (hbm_pc_id),
        .hbm_bg_id          (hbm_bg_id),
        .hbm_bank_id        (hbm_bank_id),
        .coal_empty         (coal_empty),
        .perf_merged_bursts (perf_merged_bursts),
        .perf_issued_cmds   (perf_issued_cmds)
    );

    // 1-cycle pipeline register between directory response and wave scheduler
    reg             sched_v_r;
    reg [BLK_W-1:0] sched_blk_r;
    reg [1:0]       sched_tier_r;
    reg [1:0]       sched_mode_r;
    reg [7:0]       sched_exp_r;
    reg [7:0]       sched_epoch_r;
    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            sched_v_r <= 1'b0; sched_blk_r <= 0; sched_tier_r <= 2'd1;
            sched_mode_r <= 2'b00; sched_exp_r <= 8'd0; sched_epoch_r <= 8'd0;
        end else begin
            sched_v_r     <= (emit_p0 || emit_p1 || emit_p2);
            sched_blk_r   <= dir_rsp_blk;
            sched_tier_r  <= dir_rsp_tier;
            sched_mode_r  <= cfg_plane_pass_mode;
            sched_exp_r   <= dir_rsp_exp;
            sched_epoch_r <= status_epoch_id;
        end
    end

    bp_wave_bucket_sched #(
        .BLK_W      (16),
        .FIFO_DEPTH (8),
        .PTR_W      (3)
    ) u_sched (
        .clk                (clk),
        .rst_n              (rst_n),
        .in_valid           (sched_v_r),
        .in_ready           (sched_ready),
        .in_blk_id          ({{(16-BLK_W){1'b0}}, sched_blk_r}),
        .in_tier            (sched_tier_r),
        .in_plane_mode      (sched_mode_r),
        .in_exp_e5m3        (sched_exp_r),
        .in_epoch_id        (sched_epoch_r),
        .flush_waves        (auto_flush),
        .sa_valid           (sa_valid),
        .sa_ready           (sa_ready),
        .sa_blk_id          (sa_blk_id),
        .sa_plane_id        (sa_plane_id),
        .sa_slice_shift     (sa_slice_shift),
        .sa_w_signed        (sa_w_signed),
        .sa_midpoint_tier   (sa_midpoint_tier),
        .sa_exp_e5m3        (sa_exp_e5m3),
        .sa_epoch_id        (sa_epoch_id),
        .all_buckets_empty  (sched_empty),
        .perf_waves_p0      (perf_waves_p0),
        .perf_waves_p1      (perf_waves_p1),
        .perf_waves_p2      (perf_waves_p2),
        .perf_mode_switches (perf_mode_switches)
    );
endmodule
