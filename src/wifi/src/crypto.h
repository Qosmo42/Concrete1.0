/* The little cryptography WPA2-PSK needs. */
#ifndef CRYPTO_H
#define CRYPTO_H
void hmac_sha1(const unsigned char *key, unsigned klen, const unsigned char *d, unsigned n, unsigned char out[20]);
void pbkdf2_sha1(const char *pass, const unsigned char *salt, unsigned slen, unsigned rounds, unsigned char *out, unsigned n);
/* IEEE 802.11 PRF */
void prf(const unsigned char *key, unsigned klen, const char *label, const unsigned char *d, unsigned n, unsigned char *out, unsigned olen);
/* RFC 3394; n is a multiple of 8, out gets n + 8 bytes */
void aes_wrap(const unsigned char kek[16], const unsigned char *in, unsigned n, unsigned char *out);
void random_bytes(void *p, unsigned n);
#endif
