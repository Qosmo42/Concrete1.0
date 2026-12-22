// ============================================================================
// bp_dma_engine_top.v
// Integrated 64-Block L0 Register-File BitPlane-DMA Top (JEDEC HBM3E, 48b Addr)
// ============================================================================
`timescale 1ns/1ps

module bp_dma_engine_top #(
    parameter NUM_BLOCKS = 64,
    parameter BLK_W      = 6,
    parameter NUM_SLABS  = 32,
    parameter PTR_W      = 5,
    parameter ADDR_W     = 48
) (
    input  wire               clk,
    input  wire               rst_n,

    input  wire [ADDR_W-1:0]  cfg_base_p0,
    input  wire [ADDR_W-1:0]  cfg_base_p1,
    input  wire [ADDR_W-1:0]  cfg_base_p2,
    input  wire [9:0]         cfg_tau_k_key,
    input  wire [3:0]         cfg_hyst_margin,
    input  wire [1:0]         cfg_mem_pressure,
    input  wire               cfg_allow_prune,
    input  wire               cfg_act_weight_en,

    input  wire               host_valid,
    input  wire [2:0]         host_op,
    input  wire [BLK_W-1:0]   host_blk_id,
    input  wire [7:0]         host_exp_in,
    input  wire [7:0]         host_act_scale,
    input  wire               host_scale_ovf,
    input  wire [1:0]         host_tier_in,
    input  wire               host_auto_tau,
    input  wire               host_flush,

    output wire               hbm_valid,
    input  wire               hbm_ready,
    input  wire               hbm_pending_zero,
    output wire [ADDR_W-1:0]  hbm_addr,
    output wire [2:0]         hbm_slice_cnt,
    output wire [1:0]         hbm_plane_id,
    output wire [4:0]         hbm_pc_id,
    output wire [1:0]         hbm_bg_id,
    output wire [1:0]         hbm_bank_id,

    output wire               sa_valid,
    input  wire               sa_ready,
    output wire [15:0]        sa_blk_id,
    output wire [1:0]         sa_plane_id,
    output wire [3:0]         sa_slice_shift,
    output wire               sa_w_signed,
    output wire [1:0]         sa_midpoint_tier,
    output wire [7:0]         sa_exp_e5m3,
    output wire [7:0]         sa_epoch_id,

    output wire [7:0]         status_epoch_id,
    output wire               status_reclaim_done,
    output wire               status_ood_flag,
    output wire               status_pressure_clamped,
    output wire [PTR_W:0]     status_free_p1,
    output wire [PTR_W:0]     status_free_p2,
    output wire [31:0]        perf_merged_bursts,
    output wire [31:0]        perf_issued_cmds,
    output wire [31:0]        perf_waves_p0,
    output wire [31:0]        perf_waves_p1,
    output wire [31:0]        perf_waves_p2,
    output wire [31:0]        perf_mode_switches
);
    wire               dir_rsp_valid;
    wire [BLK_W-1:0]   dir_rsp_blk;
    wire [7:0]         dir_rsp_exp;
    wire [1:0]         dir_rsp_tier;
    wire [PTR_W-1:0]   dir_rsp_ptr1;
    wire [PTR_W-1:0]   dir_rsp_ptr2;
    wire               dir_alloc_ok;
    wire               coal_empty;
    wire               sched_empty;

    wire       tau_valid;
    wire [1:0] tau_tier;
    wire       tau_esc;
    wire       tau_rec;

    bp_tau_threshold_unit u_tau (
        .clk               (clk),
        .rst_n             (rst_n),
        .valid_in          (host_valid && host_auto_tau),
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
            auto_blk_d1 <= {BLK_W{1'b0}};
            auto_exp_d1 <= 8'd0;
        end else if (host_valid && host_auto_tau) begin
            auto_blk_d1 <= host_blk_id;
            auto_exp_d1 <= host_exp_in;
        end
    end

    wire             dir_cmd_valid  = tau_valid ? 1'b1 : (host_valid && !host_auto_tau);
    wire [2:0]       dir_cmd_op     = tau_valid ? (tau_esc ? 3'b011 : (tau_rec ? 3'b100 : 3'b001)) : host_op;
    wire [BLK_W-1:0] dir_cmd_blk    = tau_valid ? auto_blk_d1 : host_blk_id;
    wire [7:0]       dir_cmd_exp    = tau_valid ? auto_exp_d1 : host_exp_in;
    wire [1:0]       dir_cmd_tier   = tau_valid ? tau_tier    : host_tier_in;

    bp_soa_dir_ctrl #(
        .NUM_BLOCKS (NUM_BLOCKS),
        .BLK_W      (BLK_W),
        .NUM_SLABS  (NUM_SLABS),
        .PTR_W      (PTR_W)
    ) u_dir (
        .clk                (clk),
        .rst_n              (rst_n),
        .cmd_valid          (dir_cmd_valid),
        .cmd_op             (dir_cmd_op),
        .cmd_blk_id         (dir_cmd_blk),
        .cmd_exp_in         (dir_cmd_exp),
        .cmd_target_tier    (dir_cmd_tier),
        .coal_empty         (coal_empty),
        .hbm_pending_zero   (hbm_pending_zero),
        .wave_inflight_zero (sched_empty),
        .rsp_valid          (dir_rsp_valid),
        .rsp_blk_id         (dir_rsp_blk),
        .rsp_exp            (dir_rsp_exp),
        .rsp_tier           (dir_rsp_tier),
        .rsp_ptr_p1         (dir_rsp_ptr1),
        .rsp_ptr_p2         (dir_rsp_ptr2),
        .rsp_alloc_ok       (dir_alloc_ok),
        .rsp_reclaim_done   (status_reclaim_done),
        .epoch_id           (status_epoch_id),
        .free_p1_count      (status_free_p1),
        .free_p2_count      (status_free_p2)
    );

    reg              pend_p1_valid, pend_p2_valid;
    reg [BLK_W-1:0]  pend_blk;
    reg [PTR_W-1:0]  pend_ptr1, pend_ptr2;

    wire coal_req_ready;
    wire coal_req_valid = dir_rsp_valid && (dir_rsp_tier >= 2'd1)
                        ? 1'b1
                        : (pend_p1_valid || pend_p2_valid);
    wire [1:0] coal_plane_id = (dir_rsp_valid && (dir_rsp_tier >= 2'd1))
                             ? 2'd0
                             : (pend_p1_valid ? 2'd1 : 2'd2);
    wire [15:0] coal_blk_id = (dir_rsp_valid && (dir_rsp_tier >= 2'd1))
                            ? {{(16-BLK_W){1'b0}}, dir_rsp_blk}
                            : {{(16-BLK_W){1'b0}}, pend_blk};
    wire [15:0] coal_ptr    = (dir_rsp_valid && (dir_rsp_tier >= 2'd1))
                            ? 16'd0
                            : (pend_p1_valid ? {{(16-PTR_W){1'b0}}, pend_ptr1}
                                             : {{(16-PTR_W){1'b0}}, pend_ptr2});

    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            pend_p1_valid <= 1'b0; pend_p2_valid <= 1'b0;
            pend_blk <= 0; pend_ptr1 <= 0; pend_ptr2 <= 0;
        end else begin
            if (dir_rsp_valid && (dir_rsp_tier >= 2'd2)) begin
                pend_p1_valid <= 1'b1;
                pend_p2_valid <= (dir_rsp_tier == 2'd3);
                pend_blk      <= dir_rsp_blk;
                pend_ptr1     <= dir_rsp_ptr1;
                pend_ptr2     <= dir_rsp_ptr2;
            end else if (coal_req_ready) begin
                if (pend_p1_valid)      pend_p1_valid <= 1'b0;
                else if (pend_p2_valid) pend_p2_valid <= 1'b0;
            end
        end
    end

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
        .cfg_pc_local_en    (1'b0),
        .cfg_tile_pc_id     (5'd0),
        .req_valid          (coal_req_valid),
        .req_ready          (coal_req_ready),
        .req_blk_id         (coal_blk_id),
        .req_plane_id       (coal_plane_id),
        .req_slot_ptr       (coal_ptr),
        .req_flush          (host_flush),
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

    wire sched_in_ready;
    bp_wave_bucket_sched #(
        .BLK_W      (16),
        .FIFO_DEPTH (8),
        .PTR_W      (3)
    ) u_sched (
        .clk                (clk),
        .rst_n              (rst_n),
        .in_valid           (dir_rsp_valid && (dir_rsp_tier >= 2'd1)),
        .in_ready           (sched_in_ready),
        .in_blk_id          ({{(16-BLK_W){1'b0}}, dir_rsp_blk}),
        .in_tier            (dir_rsp_tier),
        .in_plane_mode      (2'b00),
        .in_exp_e5m3        (dir_rsp_exp),
        .in_epoch_id        (status_epoch_id),
        .flush_waves        (host_flush),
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
