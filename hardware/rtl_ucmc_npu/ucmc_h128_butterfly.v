// =============================================================================
// ucmc_h128_butterfly.v
// Multiplier-Free +/-1 Streaming 128-Point Fast Walsh-Hadamard Transform (H_128)
//
// Architecture:
//   7-stage Radix-2 Decimation-in-Frequency Single-Path Delay Feedback (SDF)
//   pipeline with delay lengths D = {64, 32, 16, 8, 4, 2, 1}.
//   - ZERO multipliers, ZERO floating-point units, ZERO twiddle ROMs.
//   - Strictly signed integer add/subtract butterflies on DATA_W=16 bits.
//   - Exact natural-order H_128 * x output (no bit-reversal required).
//   - Shift-register delay payload omits unnecessary global async reset
//     (out_valid is masked during the 134-cycle warmup fill), eliminating a
//     2,032-fanout reset tree and using compact DFF cells.
//   - Optional scale_div128_en performs exact arithmetic right shift (>>> 7)
//     so H_128(H_128(x)) >>> 7 == x bit-for-bit.
//   - Throughput: 1 sample/cycle continuous streaming; latency: 134 cycles.
// =============================================================================

`timescale 1ns/1ps

module ucmc_fwht_sdf_stage #(
    parameter DATA_W = 16,
    parameter DELAY  = 64
) (
    input  wire                     clk,
    input  wire                     rst_n,
    input  wire                     en,
    input  wire                     sel,
    input  wire signed [DATA_W-1:0] x_in,
    output reg  signed [DATA_W-1:0] y_out
);
    reg signed [DATA_W-1:0] sr [0:DELAY-1];
    integer i;

    wire signed [DATA_W-1:0] head     = sr[DELAY-1];
    wire signed [DATA_W-1:0] sum_val  = head + x_in;
    wire signed [DATA_W-1:0] diff_val = head - x_in;

    // Delay-line payload registers: shift continuously on en (no high-fanout reset)
    always @(posedge clk) begin
        if (en) begin
            for (i = DELAY - 1; i > 0; i = i - 1) begin
                sr[i] <= sr[i - 1];
            end
            sr[0] <= sel ? diff_val : x_in;
        end
    end

    // Stage output pipeline register (cleanly reset)
    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            y_out <= {DATA_W{1'b0}};
        end else if (en) begin
            y_out <= sel ? sum_val : head;
        end
    end
endmodule


module ucmc_h128_butterfly #(
    parameter DATA_W = 16
) (
    input  wire                     clk,
    input  wire                     rst_n,
    input  wire                     in_valid,
    input  wire                     frame_sync,
    input  wire                     scale_div128_en,
    input  wire signed [DATA_W-1:0] x_in,
    output wire                     out_valid,
    output wire signed [DATA_W-1:0] y_out,
    output wire [6:0]               out_idx
);
    reg [6:0] phase_cnt;
    reg [7:0] warmup_cnt;

    wire [6:0] c6 = phase_cnt;
    wire [6:0] c5 = phase_cnt - 7'd65;
    wire [6:0] c4 = phase_cnt - 7'd98;
    wire [6:0] c3 = phase_cnt - 7'd115;
    wire [6:0] c2 = phase_cnt - 7'd124;
    wire [6:0] c1 = phase_cnt - 7'd1;   // 129 mod 128 = 1
    wire [6:0] c0 = phase_cnt - 7'd4;   // 132 mod 128 = 4

    wire signed [DATA_W-1:0] s6_out;
    wire signed [DATA_W-1:0] s5_out;
    wire signed [DATA_W-1:0] s4_out;
    wire signed [DATA_W-1:0] s3_out;
    wire signed [DATA_W-1:0] s2_out;
    wire signed [DATA_W-1:0] s1_out;
    wire signed [DATA_W-1:0] s0_out;

    ucmc_fwht_sdf_stage #(.DATA_W(DATA_W), .DELAY(64)) u_stg6 (
        .clk(clk), .rst_n(rst_n), .en(in_valid), .sel(c6[6]), .x_in(x_in),   .y_out(s6_out)
    );
    ucmc_fwht_sdf_stage #(.DATA_W(DATA_W), .DELAY(32)) u_stg5 (
        .clk(clk), .rst_n(rst_n), .en(in_valid), .sel(c5[5]), .x_in(s6_out), .y_out(s5_out)
    );
    ucmc_fwht_sdf_stage #(.DATA_W(DATA_W), .DELAY(16)) u_stg4 (
        .clk(clk), .rst_n(rst_n), .en(in_valid), .sel(c4[4]), .x_in(s5_out), .y_out(s4_out)
    );
    ucmc_fwht_sdf_stage #(.DATA_W(DATA_W), .DELAY(8)) u_stg3 (
        .clk(clk), .rst_n(rst_n), .en(in_valid), .sel(c3[3]), .x_in(s4_out), .y_out(s3_out)
    );
    ucmc_fwht_sdf_stage #(.DATA_W(DATA_W), .DELAY(4)) u_stg2 (
        .clk(clk), .rst_n(rst_n), .en(in_valid), .sel(c2[2]), .x_in(s3_out), .y_out(s2_out)
    );
    ucmc_fwht_sdf_stage #(.DATA_W(DATA_W), .DELAY(2)) u_stg1 (
        .clk(clk), .rst_n(rst_n), .en(in_valid), .sel(c1[1]), .x_in(s2_out), .y_out(s1_out)
    );
    ucmc_fwht_sdf_stage #(.DATA_W(DATA_W), .DELAY(1)) u_stg0 (
        .clk(clk), .rst_n(rst_n), .en(in_valid), .sel(c0[0]), .x_in(s1_out), .y_out(s0_out)
    );

    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            phase_cnt  <= 7'd0;
            warmup_cnt <= 8'd0;
        end else if (frame_sync) begin
            phase_cnt  <= 7'd0;
            warmup_cnt <= 8'd0;
        end else if (in_valid) begin
            phase_cnt <= phase_cnt + 7'd1;
            if (warmup_cnt < 8'd134) begin
                warmup_cnt <= warmup_cnt + 8'd1;
            end
        end
    end

    assign out_valid = (warmup_cnt >= 8'd134);
    assign out_idx   = phase_cnt - 7'd6;
    assign y_out     = scale_div128_en ? (s0_out >>> 7) : s0_out;
endmodule
