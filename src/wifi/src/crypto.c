/* SHA-1 (FIPS 180-4), HMAC (RFC 2104), PBKDF2 (RFC 8018), AES-128 (FIPS 197), AES key wrap (RFC 3394). */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "crypto.h"
typedef uint32_t u32; typedef uint8_t u8;
struct sha { u32 h[5]; u8 b[64]; unsigned n; uint64_t len; };
#define ROL(x, c) (((x) << (c)) | ((x) >> (32 - (c))))
static void block(struct sha *s, const u8 *p)
{
    u32 w[80], a = s->h[0], b = s->h[1], c = s->h[2], d = s->h[3], e = s->h[4], f, k, t;
    int i;
    for (i = 0; i < 16; ++i) w[i] = (u32)p[4 * i] << 24 | (u32)p[4 * i + 1] << 16 | (u32)p[4 * i + 2] << 8 | p[4 * i + 3];
    for (; i < 80; ++i) { t = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = ROL(t, 1); }
    for (i = 0; i < 80; ++i) {
        if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
        else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
        else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
        else { f = b ^ c ^ d; k = 0xca62c1d6; }
        t = ROL(a, 5) + f + e + k + w[i]; e = d; d = c; c = ROL(b, 30); b = a; a = t;
    }
    s->h[0] += a; s->h[1] += b; s->h[2] += c; s->h[3] += d; s->h[4] += e;
}
static void init(struct sha *s) { static const u32 h[5] = { 0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0 }; memcpy(s->h, h, 20); s->n = 0; s->len = 0; }
static void add(struct sha *s, const void *d, unsigned n)
{
    const u8 *p = d;
    s->len += n;
    while (n--) { s->b[s->n++] = *p++; if (s->n == 64) { block(s, s->b); s->n = 0; } }
}
static void end(struct sha *s, u8 *out)
{
    uint64_t bits = s->len * 8; u8 l[8], x = 0x80; int i;
    add(s, &x, 1); x = 0;
    while (s->n != 56) add(s, &x, 1);
    for (i = 0; i < 8; ++i) l[i] = (u8)(bits >> (56 - 8 * i));
    add(s, l, 8);
    for (i = 0; i < 20; ++i) out[i] = (u8)(s->h[i / 4] >> (24 - 8 * (i % 4)));
}
void hmac_sha1(const u8 *key, unsigned klen, const u8 *d, unsigned n, u8 out[20])
{
    struct sha s; u8 k[64] = { 0 }, x[64]; int i;
    if (klen > 64) { init(&s); add(&s, key, klen); end(&s, k); } else memcpy(k, key, klen);
    for (i = 0; i < 64; ++i) x[i] = k[i] ^ 0x36;
    init(&s); add(&s, x, 64); add(&s, d, n); end(&s, out);
    for (i = 0; i < 64; ++i) x[i] = k[i] ^ 0x5c;
    init(&s); add(&s, x, 64); add(&s, out, 20); end(&s, out);
}
void pbkdf2_sha1(const char *pass, const u8 *salt, unsigned slen, unsigned rounds, u8 *out, unsigned n)
{
    u8 b[64], u[20], t[20]; unsigned i, j, r, pl = (unsigned)strlen(pass);
    for (i = 1; n; ++i) {
        memcpy(b, salt, slen); b[slen] = 0; b[slen + 1] = 0; b[slen + 2] = 0; b[slen + 3] = (u8)i;
        hmac_sha1((const u8 *)pass, pl, b, slen + 4, u); memcpy(t, u, 20);
        for (r = 1; r < rounds; ++r) { hmac_sha1((const u8 *)pass, pl, u, 20, u); for (j = 0; j < 20; ++j) t[j] ^= u[j]; }
        j = n < 20 ? n : 20; memcpy(out, t, j); out += j; n -= j;
    }
}
void prf(const u8 *key, unsigned klen, const char *label, const u8 *d, unsigned n, u8 *out, unsigned olen)
{
    u8 b[256], h[20], i; unsigned l = (unsigned)strlen(label) + 1, k;
    memcpy(b, label, l); memcpy(b + l, d, n);
    for (i = 0; olen; ++i) { b[l + n] = i; hmac_sha1(key, klen, b, l + n + 1, h); k = olen < 20 ? olen : 20; memcpy(out, h, k); out += k; olen -= k; }
}
static u8 g_sbox[256];
static u8 xt(u8 x) { return (u8)(x << 1 ^ (x & 0x80 ? 0x1b : 0)); }
static void sbox(void)
{
    u8 p = 1, q = 1;
    do {   /* p runs through all elements, q is its inverse */
        p = p ^ xt(p);
        q ^= (u8)(q << 1); q ^= (u8)(q << 2); q ^= (u8)(q << 4); if (q & 0x80) q ^= 0x09;
        g_sbox[p] = (u8)(q ^ (u8)(q << 1 | q >> 7) ^ (u8)(q << 2 | q >> 6) ^ (u8)(q << 3 | q >> 5) ^ (u8)(q << 4 | q >> 4) ^ 0x63);
    } while (p != 1);
    g_sbox[0] = 0x63;
}
static void aes(const u8 rk[176], u8 s[16])
{
    int r, i; u8 t[16];
    for (i = 0; i < 16; ++i) s[i] ^= rk[i];
    for (r = 1; r <= 10; ++r) {
        for (i = 0; i < 16; ++i) t[i] = g_sbox[s[(i + 4 * (i % 4)) % 16]];
        for (i = 0; i < 16 && r < 10; i += 4) {
            u8 a = t[i], b = t[i + 1], c = t[i + 2], d = t[i + 3], x = a ^ b ^ c ^ d;
            t[i] ^= x ^ xt(a ^ b); t[i + 1] ^= x ^ xt(b ^ c); t[i + 2] ^= x ^ xt(c ^ d); t[i + 3] ^= x ^ xt(d ^ a);
        }
        for (i = 0; i < 16; ++i) s[i] = t[i] ^ rk[16 * r + i];
    }
}
void aes_wrap(const u8 kek[16], const u8 *in, unsigned n, u8 *out)
{
    u8 rk[176], b[16], rc = 1; unsigned i, j, t = 0, blocks = n / 8;
    if (!g_sbox[0]) sbox();
    memcpy(rk, kek, 16);
    for (i = 16; i < 176; i += 4) {
        u8 w[4]; memcpy(w, rk + i - 4, 4);
        if (i % 16 == 0) { u8 f = w[0]; w[0] = g_sbox[w[1]] ^ rc; w[1] = g_sbox[w[2]]; w[2] = g_sbox[w[3]]; w[3] = g_sbox[f]; rc = xt(rc); }
        for (j = 0; j < 4; ++j) rk[i + j] = rk[i + j - 16] ^ w[j];
    }
    memset(out, 0xa6, 8); memcpy(out + 8, in, n);
    for (j = 0; j < 6; ++j)
        for (i = 1; i <= blocks; ++i) {
            memcpy(b, out, 8); memcpy(b + 8, out + 8 * i, 8); aes(rk, b);
            ++t; b[7] ^= (u8)t; memcpy(out, b, 8); memcpy(out + 8 * i, b + 8, 8);
        }
}
void random_bytes(void *p, unsigned n)
{
    FILE *f = fopen("/dev/urandom", "rb");
    if (!f) f = fopen("/dev/random", "rb");
    if (!f || fread(p, 1, n, f) != n) { printf("no random numbers\n"); exit(1); }
    fclose(f);
}
