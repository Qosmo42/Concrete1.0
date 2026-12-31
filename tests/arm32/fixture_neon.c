/* ARM32 NEON fixture: integer/float vector intrinsics, built as A32 and
 * Thumb with -mcpu=cortex_a9 -mfpu=neon by run_arm32_tests.py and compared
 * buffer-for-buffer against the original under qemu-arm.
 * SPDX-License-Identifier: MIT */
#include <arm_neon.h>

void vn_add4(int *dst, const int *a, const int *b) {
    vst1q_s32(dst, vaddq_s32(vld1q_s32(a), vld1q_s32(b)));
}
void vn_sub16(unsigned char *dst, const unsigned char *a,
              const unsigned char *b) {
    vst1q_u8(dst, vsubq_u8(vld1q_u8(a), vld1q_u8(b)));
}
void vn_mul8(short *dst, const short *a, const short *b) {
    vst1q_s16(dst, vmulq_s16(vld1q_s16(a), vld1q_s16(b)));
}
void vn_dupadd(int *dst, const int *a, int k) {
    vst1q_s32(dst, vaddq_s32(vld1q_s32(a), vdupq_n_s32(k)));
}
void vn_logic(int *dst, const int *a, const int *b) {
    int32x4_t x = vld1q_s32(a), y = vld1q_s32(b);
    vst1q_s32(dst, vandq_s32(x, y));
    vst1q_s32(dst + 4, vorrq_s32(x, y));
    vst1q_s32(dst + 8, veorq_s32(x, y));
    vst1q_s32(dst + 12, vbicq_s32(x, y));
}
void vn_mla4(int *dst, const int *a, const int *b) {
    vst1q_s32(dst, vmlaq_s32(vld1q_s32(dst), vld1q_s32(a), vld1q_s32(b)));
}
void vn_fadd(float *dst, const float *a, const float *b) {
    vst1q_f32(dst, vaddq_f32(vld1q_f32(a), vld1q_f32(b)));
}
void vn_imm(int *dst) { vst1q_s32(dst, vdupq_n_s32(7)); }
void vn_setlane(int *dst, const int *a, int k) {
    vst1q_s32(dst, vsetq_lane_s32(k, vld1q_s32(a), 1));
}
void vn_neg4(int *dst, const int *a) {
    vst1q_s32(dst, vnegq_s32(vld1q_s32(a)));
}
void vn_shl4(int *dst, const int *a) {
    vst1q_s32(dst, vshlq_n_s32(vld1q_s32(a), 3));
}
void vn_ceq4(int *dst, const int *a, const int *b) {
    vst1q_u32((unsigned *)dst, vceqq_s32(vld1q_s32(a), vld1q_s32(b)));
}
void vn_max4(int *dst, const int *a, const int *b) {
    vst1q_s32(dst, vmaxq_s32(vld1q_s32(a), vld1q_s32(b)));
}
void vn_dup8(short *dst, short k) { vst1q_s16(dst, vdupq_n_s16(k)); }
