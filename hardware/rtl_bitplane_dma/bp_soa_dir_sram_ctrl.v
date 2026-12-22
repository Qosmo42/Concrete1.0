// ============================================================================
// bp_soa_dir_sram_ctrl.v
// SRAM-Macro-Backed SoA Block Directory Controller (4,096-Block Working Tile)
// with Full 100% Tier-2/3 Capacity (12-Bit Pointers), Deadlock-Free Credit Cap
// (MAX_INFLIGHT=32 >= W=16), Dirty Dynamic-Append Tracking, & Bounded RCU
//
// Interfaces with three independent single-port 6T SRAM banks (17.0 KiB total
// per 4,096-block / 1.0 MiB BF16 working tile = 1.660% SRAM capacity):
//   Bank 0: exp_sram  [4096 x 8b]  =  4.0 KiB (E5M3 scales)
//   Bank 1: tier_sram [4096 x 2b]  =  1.0 KiB (2-bit resident tier)
//   Bank 2: ptr_sram  [4096 x 24b] = 12.0 KiB ({ptr2[11:0], ptr1[11:0]} dense slot IDs)
//
// Key Correctness & Liveness Invariants:
//   1. Full 100% residency: 12-bit residual pointers address all 4,096 P1 and
//      4,096 P2 compacted 64B slots per tile (explicit ptr_overflow_err guard).
//   2. Deadlock-free credit cap (MAX_INFLIGHT=48 = 3*W slices for W=16 lanes):
//      lookup admission requires inflight_tx_cnt <= MAX_INFLIGHT - 3 = 45,
//      guaranteeing a complete W=16 wave fits in EVERY mode (pure T1/T2/T3 in
//      paired mode 00 AND plane-major modes 01/10/11) while preventing 10-bit
//      counter wraparound and bounding worst-case HBM drain latency.
//   3. Single-port streaming write-through bypass (cmd_op=3'b111): during cold
//      tile load, writes (exp, tier, dense_ptr) to single-port SRAM at 1/cycle
//      while simultaneously forwarding Pass-0 metadata to coalescer/scheduler.
//   3. Dynamic compaction integrity: ESC_ALLOC sets dirty_dyn_esc=1 whenever a
//      block escalates out of ascending block order, signaling eviction logic
//      to persist the exact 12 KiB ptr_sram permutation table (0 corruption).
//   4. Post-fence admission block & race-free quiescence: rcu_armed stalls all
//      new admissions on cycle 1; release requires both registered and live
//      quiescence across directory, coalescer, HBM queue, and wave scheduler.
// ============================================================================
`timescale 1ns/1ps

module bp_soa_dir_sram_ctrl #(
    parameter BLK_W        = 12,   // 4,096 blocks per working tile
    parameter SLOT_W       = 12,   // Full 4,096 densely compacted residual slots/plane/tile
    parameter MAX_INFLIGHT = 48    // Deadlock-free 3*W credit cap (W=16 -> paired T3 fits 16*3=48 slices)
) (
    input  wire                clk,
    input  wire                rst_n,

    // Command interface with explicit single-port & RCU/credit arbitration
    input  wire                cmd_valid,
    output wire                cmd_ready,
    input  wire [2:0]          cmd_op,          // 001=LOOKUP, 010=INIT, 011=ESC_ALLOC, 101=BULK_P2, 110=BULK_P1P2
    input  wire [BLK_W-1:0]    cmd_blk_id,
    input  wire [7:0]          cmd_exp_in,
    input  wire [1:0]          cmd_target_tier,

    // End-to-end RCU quiescence signals across ALL downstream stages
    input  wire                coal_empty,
    input  wire                hbm_pending_zero,
    input  wire                wave_inflight_zero,
    input  wire [1:0]          tx_dispatch_cnt, // +0/+1/+2/+3 slices when lookup dispatches
    input  wire                tx_commit_dec,   // -1 slice when systolic array retires a plane wave

    // External Single-Port SRAM Bank 0: exp[4096 x 8b]
    output reg                 exp_sram_ce,
    output reg                 exp_sram_we,
    output reg  [BLK_W-1:0]    exp_sram_addr,
    output reg  [7:0]          exp_sram_wdata,
    input  wire [7:0]          exp_sram_rdata,

    // External Single-Port SRAM Bank 1: tier[4096 x 2b]
    output reg                 tier_sram_ce,
    output reg                 tier_sram_we,
    output reg  [BLK_W-1:0]    tier_sram_addr,
    output reg  [1:0]          tier_sram_wdata,
    input  wire [1:0]          tier_sram_rdata,

    // External Single-Port SRAM Bank 2: ptr[4096 x 24b] = {ptr2[11:0], ptr1[11:0]}
    output reg                 ptr_sram_ce,
    output reg                 ptr_sram_we,
    output reg  [BLK_W-1:0]    ptr_sram_addr,
    output reg  [2*SLOT_W-1:0] ptr_sram_wdata,
    input  wire [2*SLOT_W-1:0] ptr_sram_rdata,

    // Response & telemetry
    output reg                 rsp_valid,
    output reg  [BLK_W-1:0]    rsp_blk_id,
    output reg  [7:0]          rsp_exp,
    output reg  [1:0]          rsp_tier,
    output reg  [2*SLOT_W-1:0] rsp_ptr_raw,
    output reg                 rsp_alloc_ok,
    output reg                 ptr_overflow_err,
    output reg                 dirty_dyn_esc,   // 1 if out-of-order dynamic append occurred (persist ptr_sram on evict)
    output reg                 rsp_reclaim_done,
    output reg                 rcu_fence_active,
    output reg  [7:0]          epoch_id,
    output reg  [1:0]          global_tier_cap,
    output reg  [9:0]          inflight_tx_cnt,
    output reg  [SLOT_W:0]     used_p1_slots,
    output reg  [SLOT_W:0]     used_p2_slots
);
    localparam [SLOT_W:0] MAX_SLOTS    = (1 << SLOT_W);    // 4,096 slots/plane/tile
    localparam [9:0]      CREDIT_LIMIT = MAX_INFLIGHT - 3; // 29 (>= W=16 lanes, reserves max +3 headroom)

    reg [SLOT_W:0]   pend_reclaim_p1;
    reg [SLOT_W:0]   pend_reclaim_p2;
    reg              rcu_armed;
    reg              sram_write_busy;
    reg [BLK_W-1:0]  last_esc_blk;
    reg              has_escalated;

    // 1-cycle pipeline tracking for single-port SRAM read latency
    reg             rd_pipe_v;
    reg [BLK_W-1:0] rd_pipe_blk;

    // Registered 1-cycle end-to-end quiescence signal (breaks cross-module timing path)
    reg end_to_end_quiescent_r;

    // Admission control: block lookups/escalations/bulk cmds under RCU fence; enforce credit cap
    wire is_lookup_cmd = (cmd_op == 3'b001) || (cmd_op == 3'b111);
    wire credit_stall  = is_lookup_cmd && (inflight_tx_cnt > CREDIT_LIMIT);
    wire write_read_haz = sram_write_busy && (cmd_op == 3'b001);
    assign cmd_ready   = !write_read_haz && !credit_stall && !(rcu_armed && cmd_valid);

    // O(1) global tier cap clamp on SRAM lookup response
    wire [1:0] eff_read_tier = (tier_sram_rdata > global_tier_cap) ? global_tier_cap : tier_sram_rdata;

    wire has_p1_room = (used_p1_slots < MAX_SLOTS);
    wire has_p2_room = (used_p2_slots < MAX_SLOTS);

    // Exact 10-bit slice conservation arithmetic (+0..3, -0..1, clamped >=0)
    wire [9:0] cnt_plus = inflight_tx_cnt + {8'd0, tx_dispatch_cnt};
    wire [9:0] cnt_next = (tx_commit_dec && (cnt_plus > 10'd0)) ? (cnt_plus - 10'd1) : cnt_plus;

    wire live_quiescent = (inflight_tx_cnt == 10'd0)
                       && (tx_dispatch_cnt == 2'd0)
                       && !rd_pipe_v
                       && coal_empty
                       && hbm_pending_zero
                       && wave_inflight_zero;

    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            exp_sram_ce            <= 1'b0; exp_sram_we  <= 1'b0; exp_sram_addr  <= 0; exp_sram_wdata  <= 0;
            tier_sram_ce           <= 1'b0; tier_sram_we <= 1'b0; tier_sram_addr <= 0; tier_sram_wdata <= 0;
            ptr_sram_ce            <= 1'b0; ptr_sram_we  <= 1'b0; ptr_sram_addr  <= 0; ptr_sram_wdata  <= 0;
            used_p1_slots          <= 0;
            used_p2_slots          <= 0;
            pend_reclaim_p1        <= 0;
            pend_reclaim_p2        <= 0;
            rcu_armed              <= 1'b0;
            rcu_fence_active       <= 1'b0;
            sram_write_busy        <= 1'b0;
            last_esc_blk           <= 0;
            has_escalated          <= 1'b0;
            dirty_dyn_esc          <= 1'b0;
            rd_pipe_v              <= 1'b0;
            rd_pipe_blk            <= 0;
            rsp_valid              <= 1'b0;
            rsp_blk_id             <= 0;
            rsp_exp                <= 0;
            rsp_tier               <= 2'd1;
            rsp_ptr_raw            <= 0;
            rsp_alloc_ok           <= 1'b0;
            ptr_overflow_err       <= 1'b0;
            rsp_reclaim_done       <= 1'b0;
            epoch_id               <= 8'd0;
            global_tier_cap        <= 2'd3;
            inflight_tx_cnt        <= 10'd0;
            end_to_end_quiescent_r <= 1'b0;
        end else begin
            exp_sram_ce      <= 1'b0; exp_sram_we  <= 1'b0;
            tier_sram_ce     <= 1'b0; tier_sram_we <= 1'b0;
            ptr_sram_ce      <= 1'b0; ptr_sram_we  <= 1'b0;
            rd_pipe_v        <= 1'b0;
            sram_write_busy  <= 1'b0;
            rsp_valid        <= 1'b0;
            rsp_alloc_ok     <= 1'b0;
            ptr_overflow_err <= 1'b0;
            rsp_reclaim_done <= 1'b0;

            end_to_end_quiescent_r <= live_quiescent;
            inflight_tx_cnt        <= cnt_next;
            rcu_fence_active       <= rcu_armed;

            // Deferred zero-copy physical release ONLY when registered AND live quiescence hold
            if (rcu_armed && end_to_end_quiescent_r && live_quiescent) begin
                if (pend_reclaim_p1 != 0) used_p1_slots <= 0;
                if (pend_reclaim_p2 != 0) used_p2_slots <= 0;
                if (pend_reclaim_p1 != 0) begin
                    dirty_dyn_esc <= 1'b0;
                    has_escalated <= 1'b0;
                end
                pend_reclaim_p1  <= 0;
                pend_reclaim_p2  <= 0;
                rcu_armed        <= 1'b0;
                rcu_fence_active <= 1'b0;
                rsp_reclaim_done <= 1'b1;
            end

            // Deliver 1-cycle SRAM lookup response with O(1) global_tier_cap clamping
            if (rd_pipe_v) begin
                rsp_valid   <= 1'b1;
                rsp_blk_id  <= rd_pipe_blk;
                rsp_exp     <= exp_sram_rdata;
                rsp_tier    <= eff_read_tier;
                rsp_ptr_raw <= ptr_sram_rdata;
            end

            if (cmd_valid && cmd_ready) begin
                case (cmd_op)
                    3'b001: begin // LOOKUP (3 parallel single-port SRAM reads)
                        exp_sram_ce    <= 1'b1; exp_sram_addr  <= cmd_blk_id;
                        tier_sram_ce   <= 1'b1; tier_sram_addr <= cmd_blk_id;
                        ptr_sram_ce    <= 1'b1; ptr_sram_addr  <= cmd_blk_id;
                        rd_pipe_v      <= 1'b1;
                        rd_pipe_blk    <= cmd_blk_id;
                    end
                    3'b010: begin // INIT_EXP (single-port write; asserts 1-cycle sram_write_busy)
                        exp_sram_ce     <= 1'b1; exp_sram_we  <= 1'b1; exp_sram_addr  <= cmd_blk_id; exp_sram_wdata  <= cmd_exp_in;
                        tier_sram_ce    <= 1'b1; tier_sram_we <= 1'b1; tier_sram_addr <= cmd_blk_id; tier_sram_wdata <= (cmd_target_tier == 2'd0) ? 2'd0 : 2'd1;
                        global_tier_cap <= 2'd3;
                        sram_write_busy <= 1'b1;
                    end
                    3'b011: begin // ESCALATE_ALLOC (dense 12-bit 64B slot compaction up to 4,096 slots)
                        if ((cmd_target_tier == 2'd2 && has_p1_room) || (cmd_target_tier == 2'd3 && has_p1_room && has_p2_room)) begin
                            if (cmd_target_tier >= 2'd2) used_p1_slots <= used_p1_slots + 1'b1;
                            if (cmd_target_tier == 2'd3) used_p2_slots <= used_p2_slots + 1'b1;
                            // Track out-of-order dynamic escalation so eviction persists ptr_sram accurately
                            if (has_escalated && (cmd_blk_id <= last_esc_blk))
                                dirty_dyn_esc <= 1'b1;
                            last_esc_blk    <= cmd_blk_id;
                            has_escalated   <= 1'b1;
                            tier_sram_ce    <= 1'b1; tier_sram_we <= 1'b1; tier_sram_addr <= cmd_blk_id; tier_sram_wdata <= cmd_target_tier;
                            ptr_sram_ce     <= 1'b1; ptr_sram_we  <= 1'b1; ptr_sram_addr  <= cmd_blk_id;
                            ptr_sram_wdata  <= {used_p2_slots[SLOT_W-1:0], used_p1_slots[SLOT_W-1:0]};
                            global_tier_cap <= 2'd3;
                            sram_write_busy <= 1'b1;
                            rsp_valid       <= 1'b1;
                            rsp_blk_id      <= cmd_blk_id;
                            rsp_tier        <= cmd_target_tier;
                            rsp_ptr_raw     <= {used_p2_slots[SLOT_W-1:0], used_p1_slots[SLOT_W-1:0]};
                            rsp_alloc_ok    <= 1'b1;
                        end else begin
                            rsp_valid        <= 1'b1;
                            rsp_blk_id       <= cmd_blk_id;
                            rsp_alloc_ok     <= 1'b0;
                            ptr_overflow_err <= 1'b1;
                        end
                    end
                    3'b101: begin // O(1) BULK RECLAIM P2 (arms RCU fence; blocks new admissions)
                        global_tier_cap  <= (global_tier_cap > 2'd2) ? 2'd2 : global_tier_cap;
                        pend_reclaim_p2  <= used_p2_slots;
                        rcu_armed        <= 1'b1;
                        rcu_fence_active <= 1'b1;
                        epoch_id         <= epoch_id + 8'd1;
                    end
                    3'b110: begin // O(1) BULK RECLAIM P1+P2 (arms RCU fence; blocks new admissions)
                        global_tier_cap  <= 2'd1;
                        pend_reclaim_p1  <= used_p1_slots;
                        pend_reclaim_p2  <= used_p2_slots;
                        rcu_armed        <= 1'b1;
                        rcu_fence_active <= 1'b1;
                        epoch_id         <= epoch_id + 8'd1;
                    end
                    3'b111: begin // INIT_STREAM_BYPASS: 1-entry/cyc cold write-through (writes SRAM + emits P0 lookup)
                        exp_sram_ce     <= 1'b1; exp_sram_we  <= 1'b1; exp_sram_addr  <= cmd_blk_id; exp_sram_wdata  <= cmd_exp_in;
                        tier_sram_ce    <= 1'b1; tier_sram_we <= 1'b1; tier_sram_addr <= cmd_blk_id; tier_sram_wdata <= cmd_target_tier;
                        ptr_sram_ce     <= 1'b1; ptr_sram_we  <= 1'b1; ptr_sram_addr  <= cmd_blk_id;
                        ptr_sram_wdata  <= {used_p2_slots[SLOT_W-1:0], used_p1_slots[SLOT_W-1:0]};
                        if (cmd_target_tier >= 2'd2 && has_p1_room) used_p1_slots <= used_p1_slots + 1'b1;
                        if (cmd_target_tier == 2'd3 && has_p2_room) used_p2_slots <= used_p2_slots + 1'b1;
                        global_tier_cap <= 2'd3;
                        sram_write_busy <= 1'b1;
                        // Simultaneous write-through bypass to coalescer + wave scheduler (0 extra SRAM ports!)
                        rsp_valid       <= 1'b1;
                        rsp_blk_id      <= cmd_blk_id;
                        rsp_exp         <= cmd_exp_in;
                        rsp_tier        <= cmd_target_tier;
                        rsp_ptr_raw     <= {used_p2_slots[SLOT_W-1:0], used_p1_slots[SLOT_W-1:0]};
                        rsp_alloc_ok    <= 1'b0; // Marks as dispatchable lookup response
                    end
                    default: ;
                endcase
            end
        end
    end
endmodule
