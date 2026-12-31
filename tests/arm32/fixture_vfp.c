/* ARM32 VFP scalar fixture: hard-float AAPCS-VFP functions, built as A32
 * and Thumb with -mcpu=cortex_a9 -mfpu=neon by run_arm32_tests.py.
 * The harness compares the reconstruction against the original over input
 * vectors under qemu-arm; float/double arguments and results travel as bit
 * patterns in the reconstructed C (see lifter_arm32.cpp).
 * SPDX-License-Identifier: MIT */
__attribute__((noinline)) float vf_add(float a, float b) { return a + b; }
float vf_arith(float a, float b) { return a * b - a / b; }
double vd_arith(double a, double b) { return a * b - a / b; }
float vf_mix(int n, float x) { return x * (float)n + 1.5f; }
int vf_cmp(float a, float b) { return a < b ? 1 : (a == b ? 0 : -1); }
int vd_cmp(double a, double b) { return a >= b; }
double vd_conv(int n, float x) { return (double)n + (double)x; }
int vf_conv(float x) { return (int)(x * 2.0f); }
unsigned vf_uconv(float x) { return (unsigned)x; }
float vf_from_u(unsigned x) { return (float)x; }
float vf_mem(const float *p) { return p[0] + p[1] + p[2] + p[3]; }
void vf_store(float *p, float v) { p[1] = v * 3.0f; }
double vd_mem(const double *p) { return p[0] + p[1]; }
void vd_store(double *p, double v) { p[2] = v; }
float vf_call(float x) { return vf_add(x, x * 2.0f) + vf_add(x, 1.0f); }
float vf_save(float a, float b, float c, float d, float e, float f, float g,
              float h, float i) {
    float s = a + b + c + d + e + f + g + h + i;
    return vf_add(s, a * i) + b * h;
}
double vd_save(double a, double b) {
    return (double)vf_add((float)a, (float)b) + a * b;
}
float vf_loop(const float *p, int n) {
    float s = 0.0f;
    for (int i = 0; i < n; i++) s += p[i] * 2.0f;
    return s;
}
double vd_loop(const double *p, int n) {
    double s = 0.0;
    for (int i = 0; i < n; i++) s += p[i];
    return s;
}
float vf_abs(float x) { return __builtin_fabsf(x); }
double vd_neg(double x) { return -x; }
float vf_max(float a, float b) { return a > b ? a : b; }
double vd_min(double a, double b) { return a < b ? a : b; }
float vf_sqrt(float x) { return __builtin_sqrtf(x); }
