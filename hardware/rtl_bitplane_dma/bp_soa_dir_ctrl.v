// ============================================================================
// bp_soa_dir_ctrl.v
// 64-Block L0 Register-File SoA Block Directory Controller
// with End-to-End RCU Quiescence Fence & Free-Slot Slab Allocator
// ============================================================================
`timescale 1ns/1ps

module bp_soa_dir_ctrl #(
    parameter NUM_BLOCKS = 64,
    parameter BLK_W      = 6,
    parameter NUM_SLABS  = 32,
    parameter PTR_W      = 5
) (
    input  wire                clk,
    input  wire                rst_n,

    input  wire                cmd_valid,
    input  wire [2:0]          cmd_op,
    input  wire [BLK_W-1:0]    cmd_blk_id,
    input  wire [7:0]          cmd_exp_in,
    input  wire [1:0]          cmd_target_tier,

    // End-to-end RCU quiescence inputs (scheduler + coalescer + HBM queue)
    input  wire                coal_empty,
    input  wire                hbm_pending_zero,
    input  wire                wave_inflight_zero,

    output reg                 rsp_valid,
    output reg  [BLK_W-1:0]    rsp_blk_id,
    output reg  [7:0]          rsp_exp,
    output reg  [1:0]          rsp_tier,
    output reg  [PTR_W-1:0]    rsp_ptr_p1,
    output reg  [PTR_W-1:0]    rsp_ptr_p2,
    output reg                 rsp_alloc_ok,
    output reg                 rsp_reclaim_done,
    output reg  [7:0]          epoch_id,
    output wire [PTR_W:0]      free_p1_count,
    output wire [PTR_W:0]      free_p2_count
);
    reg [7:0]        exp_arr  [0:NUM_BLOCKS-1];
    reg [1:0]        tier_arr [0:NUM_BLOCKS-1];
    reg [PTR_W-1:0]  ptr1_arr [0:NUM_BLOCKS-1];
    reg [PTR_W-1:0]  ptr2_arr [0:NUM_BLOCKS-1];

    reg [NUM_SLABS-1:0] free_bmp_p1;
    reg [NUM_SLABS-1:0] free_bmp_p2;
    reg [NUM_SLABS-1:0] pending_free_p1;
    reg [NUM_SLABS-1:0] pending_free_p2;
    reg                 rcu_reclaim_armed;

    wire rcu_quiescent = coal_empty && hbm_pending_zero && wave_inflight_zero;

    reg [PTR_W-1:0] first_free_p1, first_free_p2;
    reg             has_free_p1, has_free_p2;

    integer k;
    always @(*) begin
        has_free_p1 = 1'b0; first_free_p1 = {PTR_W{1'b0}};
        has_free_p2 = 1'b0; first_free_p2 = {PTR_W{1'b0}};
        for (k = NUM_SLABS - 1; k >= 0; k = k - 1) begin
            if (free_bmp_p1[k]) begin has_free_p1 = 1'b1; first_free_p1 = k[PTR_W-1:0]; end
            if (free_bmp_p2[k]) begin has_free_p2 = 1'b1; first_free_p2 = k[PTR_W-1:0]; end
        end
    end

    reg [PTR_W:0] cnt_p1, cnt_p2;
    always @(*) begin
        cnt_p1 = {(PTR_W+1){1'b0}};
        cnt_p2 = {(PTR_W+1){1'b0}};
        for (k = 0; k < NUM_SLABS; k = k + 1) begin
            cnt_p1 = cnt_p1 + {{PTR_W{1'b0}}, free_bmp_p1[k]};
            cnt_p2 = cnt_p2 + {{PTR_W{1'b0}}, free_bmp_p2[k]};
        end
    end
    assign free_p1_count = cnt_p1;
    assign free_p2_count = cnt_p2;

    integer i;
    reg [1:0]       cur_t;
    reg [PTR_W-1:0] alloc_p1_idx, alloc_p2_idx;
    reg             need_p1, need_p2, can_alloc;

    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            for (i = 0; i < NUM_BLOCKS; i = i + 1) begin
                exp_arr[i]  <= 8'd0;
                tier_arr[i] <= 2'd1;
                ptr1_arr[i] <= {PTR_W{1'b0}};
                ptr2_arr[i] <= {PTR_W{1'b0}};
            end
            free_bmp_p1       <= {NUM_SLABS{1'b1}};
            free_bmp_p2       <= {NUM_SLABS{1'b1}};
            pending_free_p1   <= {NUM_SLABS{1'b0}};
            pending_free_p2   <= {NUM_SLABS{1'b0}};
            rcu_reclaim_armed <= 1'b0;
            epoch_id          <= 8'd0;
            rsp_valid         <= 1'b0;
            rsp_blk_id        <= {BLK_W{1'b0}};
            rsp_exp           <= 8'd0;
            rsp_tier          <= 2'd1;
            rsp_ptr_p1        <= {PTR_W{1'b0}};
            rsp_ptr_p2        <= {PTR_W{1'b0}};
            rsp_alloc_ok      <= 1'b0;
            rsp_reclaim_done  <= 1'b0;
        end else begin
            rsp_valid        <= 1'b0;
            rsp_alloc_ok     <= 1'b0;
            rsp_reclaim_done <= 1'b0;

            if (rcu_reclaim_armed && rcu_quiescent) begin
                free_bmp_p1       <= free_bmp_p1 | pending_free_p1;
                free_bmp_p2       <= free_bmp_p2 | pending_free_p2;
                pending_free_p1   <= {NUM_SLABS{1'b0}};
                pending_free_p2   <= {NUM_SLABS{1'b0}};
                rcu_reclaim_armed <= 1'b0;
                rsp_reclaim_done  <= 1'b1;
            end

            if (cmd_valid) begin
                cur_t = tier_arr[cmd_blk_id];
                case (cmd_op)
                    3'b001: begin
                        rsp_valid  <= 1'b1;
                        rsp_blk_id <= cmd_blk_id;
                        rsp_exp    <= exp_arr[cmd_blk_id];
                        rsp_tier   <= cur_t;
                        rsp_ptr_p1 <= ptr1_arr[cmd_blk_id];
                        rsp_ptr_p2 <= ptr2_arr[cmd_blk_id];
                    end
                    3'b010: begin
                        exp_arr[cmd_blk_id]  <= cmd_exp_in;
                        tier_arr[cmd_blk_id] <= (cmd_target_tier == 2'd0) ? 2'd0 : 2'd1;
                        rsp_valid            <= 1'b1;
                        rsp_blk_id           <= cmd_blk_id;
                        rsp_exp              <= cmd_exp_in;
                        rsp_tier             <= (cmd_target_tier == 2'd0) ? 2'd0 : 2'd1;
                    end
                    3'b011: begin
                        need_p1   = (cmd_target_tier >= 2'd2) && (cur_t < 2'd2);
                        need_p2   = (cmd_target_tier == 2'd3) && (cur_t < 2'd3);
                        can_alloc = (!need_p1 || has_free_p1) && (!need_p2 || has_free_p2) && !rcu_reclaim_armed;
                        alloc_p1_idx = need_p1 ? first_free_p1 : ptr1_arr[cmd_blk_id];
                        alloc_p2_idx = need_p2 ? first_free_p2 : ptr2_arr[cmd_blk_id];

                        rsp_valid    <= 1'b1;
                        rsp_blk_id   <= cmd_blk_id;
                        rsp_exp      <= exp_arr[cmd_blk_id];
                        rsp_alloc_ok <= can_alloc;
                        if (can_alloc) begin
                            if (need_p1) begin
                                ptr1_arr[cmd_blk_id]      <= alloc_p1_idx;
                                free_bmp_p1[alloc_p1_idx] <= 1'b0;
                            end
                            if (need_p2) begin
                                ptr2_arr[cmd_blk_id]      <= alloc_p2_idx;
                                free_bmp_p2[alloc_p2_idx] <= 1'b0;
                            end
                            tier_arr[cmd_blk_id] <= cmd_target_tier;
                            rsp_tier             <= cmd_target_tier;
                            rsp_ptr_p1           <= alloc_p1_idx;
                            rsp_ptr_p2           <= alloc_p2_idx;
                        end else begin
                            rsp_tier   <= cur_t;
                            rsp_ptr_p1 <= ptr1_arr[cmd_blk_id];
                            rsp_ptr_p2 <= ptr2_arr[cmd_blk_id];
                        end
                    end
                    3'b100: begin
                        if (cur_t == 2'd3 && cmd_target_tier <= 2'd2) begin
                            pending_free_p2[ptr2_arr[cmd_blk_id]] <= 1'b1;
                            rcu_reclaim_armed <= 1'b1;
                        end
                        if (cur_t >= 2'd2 && cmd_target_tier <= 2'd1) begin
                            pending_free_p1[ptr1_arr[cmd_blk_id]] <= 1'b1;
                            rcu_reclaim_armed <= 1'b1;
                        end
                        tier_arr[cmd_blk_id] <= cmd_target_tier;
                        epoch_id             <= epoch_id + 8'd1;
                        rsp_valid            <= 1'b1;
                        rsp_blk_id           <= cmd_blk_id;
                        rsp_exp              <= exp_arr[cmd_blk_id];
                        rsp_tier             <= cmd_target_tier;
                    end
                    3'b101: begin
                        for (i = 0; i < NUM_BLOCKS; i = i + 1) begin
                            if (tier_arr[i] == 2'd3) tier_arr[i] <= 2'd2;
                        end
                        pending_free_p2   <= pending_free_p2 | (~free_bmp_p2);
                        rcu_reclaim_armed <= 1'b1;
                        epoch_id          <= epoch_id + 8'd1;
                        rsp_valid         <= 1'b1;
                        rsp_tier          <= 2'd2;
                    end
                    3'b110: begin
                        for (i = 0; i < NUM_BLOCKS; i = i + 1) begin
                            if (tier_arr[i] >= 2'd2) tier_arr[i] <= 2'd1;
                        end
                        pending_free_p1   <= pending_free_p1 | (~free_bmp_p1);
                        pending_free_p2   <= pending_free_p2 | (~free_bmp_p2);
                        rcu_reclaim_armed <= 1'b1;
                        epoch_id          <= epoch_id + 8'd1;
                        rsp_valid         <= 1'b1;
                        rsp_tier          <= 2'd1;
                    end
                    default: ;
                endcase
            end
        end
    end
endmodule
