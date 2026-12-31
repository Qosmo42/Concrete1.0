/*
 * xor_strings.c -- BINORYX obfuscation fixture.
 *
 * The payload lives in a stack buffer as XOR-encrypted bytes and is decrypted
 * in a loop at run time. fx_str_checksum uses a single-byte key;
 * fx_str_rolling uses a rolling key derived from key = key*31 + 7.
 *
 * No libc, no .rodata strings, integer in / integer out, all loops bounded.
 */

typedef unsigned int  u32;
typedef unsigned char u8;

/* "BINORYX-fixture" ^ 0x5A, 17 bytes */
__attribute__((visibility("default")))
int fx_str_checksum(int a)
{
    unsigned char buf[17] = {
        0x08, 0x3F, 0x09, 0x35, 0x2F, 0x28, 0x39, 0x3F,
        0x02, 0x77, 0x3C, 0x33, 0x22, 0x2E, 0x2F, 0x28,
        0x3F,
    };
    const u8 key = 0x5A;
    u32 h = 0x811C9DC5u;            /* FNV-1a offset basis */
    int i;

    for (i = 0; i < 17; i++) {
        buf[i] = (u8)(buf[i] ^ key);
    }

    for (i = 0; i < 17; i++) {
        h ^= (u32)buf[i];
        h *= 0x01000193u;           /* FNV-1a prime */
    }

    return (int)(h ^ ((u32)a & 0xFFFFu));
}

/* "rolling-key-blob-001" ^ rolling key (0x2B, then k = k*31 + 7), 20 bytes */
__attribute__((visibility("default")))
int fx_str_rolling(int a)
{
    unsigned char buf[20] = {
        0x59, 0x53, 0x27, 0x70, 0x02, 0x92, 0xEC, 0xF1,
        0xC0, 0xD9, 0xB2, 0xB1, 0x89, 0x10, 0x64, 0x3E,
        0x06, 0x0C, 0x7B, 0x2D,
    };
    u32 key = 0x2Bu;
    u32 h = 0x1234u;
    int i;

    for (i = 0; i < 20; i++) {
        buf[i] = (u8)(buf[i] ^ (u8)key);
        key = (key * 31u + 7u) & 0xFFu;
    }

    for (i = 0; i < 20; i++) {
        h = ((h << 5) | (h >> 27)) ^ (u32)buf[i];
    }

    return (int)(h + ((u32)a & 0xFFu));
}
