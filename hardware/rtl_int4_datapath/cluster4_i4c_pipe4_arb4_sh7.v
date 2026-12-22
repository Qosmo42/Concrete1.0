// Connected 4-Tile Composable INT4 Cluster + Skid Buffers + Round-Robin Arbiter +
// 4-Stage Pipelined 7-bit-Shift Q32 Scale Unit + 4x64-bit Accumulators + Sticky OOD Flags.
// Requires `pe_tile_int4_comp_i8.v` in the same compilation unit.
module cluster4_i4c_pipe4_arb4_sh7 (
    input  wire         clk,
    input  wire         rst_n,
    input  wire [3:0]   en,
    input  wire [3:0]   pe_clr,
    input  wire [3:0]   grp_done,
    input  wire [3:0]   out_clr,
    input  wire [3:0]   w_signed,
    input  wire [3:0]   a_signed,
    input  wire [7:0]   slice_shift,
    input  wire [15:0]  lane_mask,
    input  wire [255:0] w_packed,
    input  wire [255:0] a_packed,
    input  wire [15:0]  mx_bus,
    input  wire [15:0]  mw_bus,
    input  wire [27:0]  sh_bus,
    output reg  [255:0] q32_acc_bus,
    output reg  [3:0]   ood_sticky,
    output reg          stall_out
);
    wire signed [31:0] pe_acc [0:3];
    genvar t;
    generate
        for (t = 0; t < 4; t = t + 1) begin : gen_tiles
            pe_tile_int4_comp_i8 u_pe (
                .clk(clk), .rst_n(rst_n), .en(en[t]), .acc_clear(pe_clr[t]),
                .w_signed(w_signed[t]), .a_signed(a_signed[t]),
                .slice_shift(slice_shift[2 * t +: 2]),
                .lane_mask(lane_mask),
                .w_packed_in(w_packed[64 * t +: 64]),
                .a_packed_in(a_packed[64 * t +: 64]),
                .acc_out(pe_acc[t])
            );
        end
    endgenerate

    // 1-entry skid buffers per tile + fair round-robin arbiter
    reg [3:0]         skid_valid;
    reg signed [22:0] skid_d  [0:3];
    reg [3:0]         skid_mx [0:3];
    reg [3:0]         skid_mw [0:3];
    reg signed [6:0]  skid_sh [0:3];
    reg [1:0]         rr_ptr;

    wire [3:0] grant_oh;
    reg  [1:0] grant_id;
    reg        grant_valid;
    always @(*) begin
        grant_valid = 1'b0;
        grant_id    = rr_ptr;
        case (rr_ptr)
            2'd0: if (skid_valid[0])      begin grant_valid = 1'b1; grant_id = 2'd0; end
                  else if (skid_valid[1]) begin grant_valid = 1'b1; grant_id = 2'd1; end
                  else if (skid_valid[2]) begin grant_valid = 1'b1; grant_id = 2'd2; end
                  else if (skid_valid[3]) begin grant_valid = 1'b1; grant_id = 2'd3; end
            2'd1: if (skid_valid[1])      begin grant_valid = 1'b1; grant_id = 2'd1; end
                  else if (skid_valid[2]) begin grant_valid = 1'b1; grant_id = 2'd2; end
                  else if (skid_valid[3]) begin grant_valid = 1'b1; grant_id = 2'd3; end
                  else if (skid_valid[0]) begin grant_valid = 1'b1; grant_id = 2'd0; end
            2'd2: if (skid_valid[2])      begin grant_valid = 1'b1; grant_id = 2'd2; end
                  else if (skid_valid[3]) begin grant_valid = 1'b1; grant_id = 2'd3; end
                  else if (skid_valid[0]) begin grant_valid = 1'b1; grant_id = 2'd0; end
                  else if (skid_valid[1]) begin grant_valid = 1'b1; grant_id = 2'd1; end
            default: if (skid_valid[3])   begin grant_valid = 1'b1; grant_id = 2'd3; end
                  else if (skid_valid[0]) begin grant_valid = 1'b1; grant_id = 2'd0; end
                  else if (skid_valid[1]) begin grant_valid = 1'b1; grant_id = 2'd1; end
                  else if (skid_valid[2]) begin grant_valid = 1'b1; grant_id = 2'd2; end
        endcase
    end
    assign grant_oh = grant_valid ? (4'b0001 << grant_id) : 4'b0000;

    integer k;
    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            skid_valid <= 4'b0000; rr_ptr <= 2'd0; stall_out <= 1'b0;
            for (k = 0; k < 4; k = k + 1) begin
                skid_d[k] <= 23'sd0; skid_mx[k] <= 4'd0; skid_mw[k] <= 4'd0; skid_sh[k] <= 7'sd0;
            end
        end else begin
            stall_out <= |(grp_done & skid_valid & ~grant_oh);
            if (grant_valid) rr_ptr <= grant_id + 2'd1;
            for (k = 0; k < 4; k = k + 1) begin
                if (grp_done[k]) begin
                    skid_valid[k] <= 1'b1;
                    skid_d[k]     <= pe_acc[k][22:0];
                    skid_mx[k]    <= mx_bus[4 * k +: 4];
                    skid_mw[k]    <= mw_bus[4 * k +: 4];
                    skid_sh[k]    <= sh_bus[7 * k +: 7];
                end else if (grant_oh[k]) begin
                    skid_valid[k] <= 1'b0;
                end
            end
        end
    end

    wire signed [22:0] d_mux  = skid_d[grant_id];
    wire [3:0]         mx_mux = skid_mx[grant_id];
    wire [3:0]         mw_mux = skid_mw[grant_id];
    wire signed [6:0]  sh_mux = skid_sh[grant_id];
    wire [7:0]         m_prod = mx_mux * mw_mux;

    reg               s1_v;
    reg [1:0]         s1_tile;
    reg signed [22:0] s1_d;
    reg [7:0]         s1_m;
    reg signed [6:0]  s1_sh;
    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            s1_v <= 1'b0; s1_tile <= 2'd0; s1_d <= 23'sd0; s1_m <= 8'd0; s1_sh <= 7'sd0;
        end else begin
            s1_v <= grant_valid; s1_tile <= grant_id; s1_d <= d_mux; s1_m <= m_prod; s1_sh <= sh_mux;
        end
    end

    wire signed [31:0] dm_prod = s1_d * $signed({1'b0, s1_m});
    reg                s2_v;
    reg [1:0]          s2_tile;
    reg signed [31:0]  s2_prod;
    reg signed [6:0]   s2_sh;
    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            s2_v <= 1'b0; s2_tile <= 2'd0; s2_prod <= 32'sd0; s2_sh <= 7'sd0;
        end else begin
            s2_v <= s1_v; s2_tile <= s1_tile; s2_prod <= dm_prod; s2_sh <= s1_sh;
        end
    end

    wire signed [63:0] prod_ext    = {{32{s2_prod[31]}}, s2_prod};
    wire               is_neg_sh   = s2_sh[6];
    wire [5:0]         lsh_amt     = is_neg_sh ? 6'd0 : s2_sh[5:0];
    wire [6:0]         neg_sh      = -s2_sh;
    wire [5:0]         rsh_amt     = is_neg_sh ? (neg_sh[6] ? 6'd63 : neg_sh[5:0]) : 6'd0;
    wire signed [63:0] q_shifted   = is_neg_sh ? (prod_ext >>> rsh_amt) : (prod_ext << lsh_amt);
    wire               prod_nz     = (s2_prod != 32'sd0);
    wire               rsh_inexact = is_neg_sh & prod_nz & ((neg_sh > 7'd63) | ((q_shifted << rsh_amt) != prod_ext));
    wire               lsh_ovf     = (~is_neg_sh) & prod_nz & ((q_shifted >>> lsh_amt) != prod_ext);
    wire               next_ood    = rsh_inexact | lsh_ovf;

    reg               s3_v;
    reg [1:0]         s3_tile;
    reg signed [63:0] s3_q;
    reg               s3_ood;
    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            s3_v <= 1'b0; s3_tile <= 2'd0; s3_q <= 64'sd0; s3_ood <= 1'b0;
        end else begin
            s3_v <= s2_v; s3_tile <= s2_tile; s3_q <= q_shifted; s3_ood <= next_ood;
        end
    end

    reg signed [63:0] cur_acc;
    always @(*) begin
        case (s3_tile)
            2'd0:    cur_acc = q32_acc_bus[63:0];
            2'd1:    cur_acc = q32_acc_bus[127:64];
            2'd2:    cur_acc = q32_acc_bus[191:128];
            default: cur_acc = q32_acc_bus[255:192];
        endcase
    end
    wire signed [63:0] sum_acc = cur_acc + s3_q;
    wire               add_ovf = (~(cur_acc[63] ^ s3_q[63])) & (sum_acc[63] ^ cur_acc[63]);

    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            q32_acc_bus <= 256'd0;
            ood_sticky  <= 4'b0000;
        end else begin
            for (k = 0; k < 4; k = k + 1) begin
                if (out_clr[k]) begin
                    q32_acc_bus[64 * k +: 64] <= 64'd0;
                    ood_sticky[k]             <= 1'b0;
                end else if (s3_v && (s3_tile == k[1:0])) begin
                    q32_acc_bus[64 * k +: 64] <= sum_acc;
                    ood_sticky[k]             <= ood_sticky[k] | s3_ood | add_ovf;
                end
            end
        end
    end
endmodule
