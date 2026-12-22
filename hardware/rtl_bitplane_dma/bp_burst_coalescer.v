// ============================================================================
// bp_burst_coalescer.v
// JEDEC HBM3E (32 PC x 32-bit, BL8 32B Burst, 1 KiB Page) Logical Burst
// Coalescer & 48-Bit Row-XOR Address Mapper
//
// Translates logical (block_id, plane_id, slot_ptr) 64B slice requests into
// 48-bit physical HBM3E descriptors (covering up to 256 TiB multi-stack pools).
// Each 64B bit-plane slice equals exactly 2 contiguous 32B BL8 bursts inside
// the same bank and 1 KiB DRAM row. Up to 4 contiguous 64B slices merge into a
// 256B BG-interleaved logical descriptor expanded by the per-PC DRAM scheduler.
// ============================================================================
`timescale 1ns/1ps

module bp_burst_coalescer #(
    parameter ADDR_W = 48,
    parameter BLK_W  = 16,
    parameter PTR_W  = 16
) (
    input  wire              clk,
    input  wire              rst_n,

    // 48-bit base addresses for contiguous plane pools (4 MiB = 2^22 B aligned)
    input  wire [ADDR_W-1:0] base_addr_p0,
    input  wire [ADDR_W-1:0] base_addr_p1,
    input  wire [ADDR_W-1:0] base_addr_p2,
    input  wire              cfg_pc_local_en, // 1 = inverse-XOR encode cfg_tile_pc_id into bits[12:8]
    input  wire [4:0]        cfg_tile_pc_id,  // Fixed physical PC owned by this tile when cfg_pc_local_en=1

    // Incoming logical 64B slice fetch request
    input  wire              req_valid,
    output wire              req_ready,
    input  wire [BLK_W-1:0]  req_blk_id,
    input  wire [1:0]        req_plane_id,   // 0=P0, 1=P1, 2=P2
    input  wire [PTR_W-1:0]  req_slot_ptr,   // Compacted dense 64B slot for P1/P2
    input  wire              req_flush,

    // Outgoing logical HBM3E descriptor (1..4 x 64B = 2..8 x 32B BL8 bursts)
    output reg               hbm_valid,
    input  wire              hbm_ready,
    output reg  [ADDR_W-1:0] hbm_addr,
    output reg  [2:0]        hbm_slice_cnt,  // 1..4 contiguous 64B slices
    output reg  [1:0]        hbm_plane_id,
    output reg  [4:0]        hbm_pc_id,      // 32 pseudo-channels per HBM3E stack!
    output reg  [1:0]        hbm_bg_id,      // 4 bank groups per PC
    output reg  [1:0]        hbm_bank_id,    // 4 banks per BG

    // End-to-end RCU emptiness indicator & telemetry
    output wire              coal_empty,
    output reg  [31:0]       perf_merged_bursts,
    output reg  [31:0]       perf_issued_cmds
);
    // Zero-adder 48-bit physical address (4 MiB-aligned plane segment + 16-bit 64B slot)
    wire [15:0] cur_slot = (req_plane_id == 2'd0) ? req_blk_id : req_slot_ptr;
    reg  [ADDR_W-1:22] cur_seg;
    always @(*) begin
        case (req_plane_id)
            2'd0:    cur_seg = base_addr_p0[ADDR_W-1:22];
            2'd1:    cur_seg = base_addr_p1[ADDR_W-1:22];
            default: cur_seg = base_addr_p2[ADDR_W-1:22];
        endcase
    end
    wire [ADDR_W-1:0] req_raw_addr  = {cur_seg, cur_slot, 6'd0};
    // Inverse-XOR PC pre-encoding guarantees map_pc(addr) == cfg_tile_pc_id identically across ALL rows!
    wire [4:0]        req_pc_enc    = cfg_pc_local_en
                                    ? (cfg_tile_pc_id ^ req_raw_addr[23:19] ^ req_raw_addr[28:24])
                                    : req_raw_addr[12:8];
    wire [ADDR_W-1:0] req_phys_addr = {req_raw_addr[ADDR_W-1:13], req_pc_enc, req_raw_addr[7:0]};

    reg               acc_valid;
    reg [ADDR_W-1:22] acc_seg;
    reg [15:0]        acc_base_slot;
    reg [15:0]        acc_next_slot;
    reg [2:0]         acc_cnt;
    reg [1:0]         acc_plane;

    wire [ADDR_W-1:0] acc_raw_addr  = {acc_seg, acc_base_slot, 6'd0};
    wire [4:0]        acc_pc_enc    = cfg_pc_local_en
                                    ? (cfg_tile_pc_id ^ acc_raw_addr[23:19] ^ acc_raw_addr[28:24])
                                    : acc_raw_addr[12:8];
    wire [ADDR_W-1:0] acc_base_addr = {acc_raw_addr[ADDR_W-1:13], acc_pc_enc, acc_raw_addr[7:0]};
    assign coal_empty = (!acc_valid) && (!hbm_valid);

    wire out_can_accept = (!hbm_valid) || hbm_ready;
    // Coalesce up to 4 contiguous 64B slices within the same 256B BG-interleaved group
    wire is_contiguous  = acc_valid
                       && (req_plane_id == acc_plane)
                       && (cur_slot == acc_next_slot)
                       && (acc_cnt < 3'd4)
                       && (acc_base_slot[15:2] == cur_slot[15:2]);

    assign req_ready = is_contiguous || out_can_accept;

    // Exact JEDEC JESD238B.01 HBM3E address mapping (512 KiB = 2^19 B stack stripe):
    //   [4:0]  : 32B BL8 burst offset
    //   [5]    : 2nd 32B BL8 half of the 64B slice (SAME bank & SAME 1 KiB open row!)
    //   [7:6]  : BG[1:0] (clean rotation 0->1->2->3 without row-XOR boundary alias!)
    //   [12:8] : PC[4:0] (32 PCs/stack, XORed with folded row bits [23:19] ^ [28:24])
    //   [14:13]: Bank[1:0] (4 banks/BG, XORed with folded row bits [25:24] ^ [27:26])
    //   [18:15]: upper 4 column bits (16 x 64B = 32 x 32B = exact 1 KiB page/PC!)
    //   [47:19]: 29-bit row + stack index (48-bit physical address space)
    function [1:0] map_bg;
        input [ADDR_W-1:0] addr;
        begin
            map_bg = addr[7:6];
        end
    endfunction

    function [4:0] map_pc;
        input [ADDR_W-1:0] addr;
        begin
            map_pc = addr[12:8] ^ addr[23:19] ^ addr[28:24];
        end
    endfunction

    function [1:0] map_bank;
        input [ADDR_W-1:0] addr;
        begin
            map_bank = addr[14:13] ^ addr[25:24] ^ addr[27:26];
        end
    endfunction

    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            acc_valid          <= 1'b0;
            acc_seg            <= {(ADDR_W-22){1'b0}};
            acc_base_slot      <= 16'd0;
            acc_next_slot      <= 16'd0;
            acc_cnt            <= 3'd0;
            acc_plane          <= 2'd0;
            hbm_valid          <= 1'b0;
            hbm_addr           <= {ADDR_W{1'b0}};
            hbm_slice_cnt      <= 3'd0;
            hbm_plane_id       <= 2'd0;
            hbm_pc_id          <= 5'd0;
            hbm_bg_id          <= 2'd0;
            hbm_bank_id        <= 2'd0;
            perf_merged_bursts <= 32'd0;
            perf_issued_cmds   <= 32'd0;
        end else begin
            if (hbm_valid && hbm_ready) begin
                hbm_valid <= 1'b0;
            end

            if (req_valid && req_ready) begin
                if (is_contiguous) begin
                    acc_cnt            <= acc_cnt + 3'd1;
                    acc_next_slot      <= acc_next_slot + 16'd1;
                    perf_merged_bursts <= perf_merged_bursts + 32'd1;
                    if (req_flush || (acc_cnt == 3'd3)) begin
                        if (out_can_accept) begin
                            hbm_valid        <= 1'b1;
                            hbm_addr         <= acc_base_addr;
                            hbm_slice_cnt    <= acc_cnt + 3'd1;
                            hbm_plane_id     <= acc_plane;
                            hbm_pc_id        <= map_pc(acc_base_addr);
                            hbm_bg_id        <= map_bg(acc_base_addr);
                            hbm_bank_id      <= map_bank(acc_base_addr);
                            perf_issued_cmds <= perf_issued_cmds + 32'd1;
                            acc_valid        <= 1'b0;
                            acc_cnt          <= 3'd0;
                        end
                    end
                end else begin
                    if (acc_valid && out_can_accept) begin
                        hbm_valid        <= 1'b1;
                        hbm_addr         <= acc_base_addr;
                        hbm_slice_cnt    <= acc_cnt;
                        hbm_plane_id     <= acc_plane;
                        hbm_pc_id        <= map_pc(acc_base_addr);
                        hbm_bg_id        <= map_bg(acc_base_addr);
                        hbm_bank_id      <= map_bank(acc_base_addr);
                        perf_issued_cmds <= perf_issued_cmds + 32'd1;
                    end
                    if (req_flush && !acc_valid && out_can_accept) begin
                        hbm_valid        <= 1'b1;
                        hbm_addr         <= req_phys_addr;
                        hbm_slice_cnt    <= 3'd1;
                        hbm_plane_id     <= req_plane_id;
                        hbm_pc_id        <= map_pc(req_phys_addr);
                        hbm_bg_id        <= map_bg(req_phys_addr);
                        hbm_bank_id      <= map_bank(req_phys_addr);
                        perf_issued_cmds <= perf_issued_cmds + 32'd1;
                        acc_valid        <= 1'b0;
                        acc_cnt          <= 3'd0;
                    end else begin
                        acc_valid     <= 1'b1;
                        acc_seg       <= cur_seg;
                        acc_base_slot <= cur_slot;
                        acc_next_slot <= cur_slot + 16'd1;
                        acc_cnt       <= 3'd1;
                        acc_plane     <= req_plane_id;
                    end
                end
            end else if (req_flush && acc_valid && out_can_accept) begin
                hbm_valid        <= 1'b1;
                hbm_addr         <= acc_base_addr;
                hbm_slice_cnt    <= acc_cnt;
                hbm_plane_id     <= acc_plane;
                hbm_pc_id        <= map_pc(acc_base_addr);
                hbm_bg_id        <= map_bg(acc_base_addr);
                hbm_bank_id      <= map_bank(acc_base_addr);
                perf_issued_cmds <= perf_issued_cmds + 32'd1;
                acc_valid        <= 1'b0;
                acc_cnt          <= 3'd0;
            end
        end
    end
endmodule
