/* Secret-recovery example fixture.
 *
 * Two known plaintexts are stored XOR-encrypted (single-byte key and
 * repeating 8-byte key, both keys inside the binary), next to one plain
 * banner string. Neither plaintext appears in `strings` output.
 *
 * Build the shipped stripped binary with:
 *   gcc -O1 -shared -fPIC -o secret_fixture.so secret_fixture.c
 *   strip secret_fixture.so
 *
 * Then:  binoryx -i secret_fixture.so -o secret_fixture.reconstructed.c
 * The reconstructed C contains both plaintexts as decrypted_* arrays with
 * the recovered key printed beside each one. See docs/COMPARISON.md for
 * the measured Ghidra comparison on this fixture.
 *
 * SPDX-License-Identifier: MIT
 */

#include <stddef.h>
static const unsigned char xor1_key = 90;
static const unsigned char enc_xor1[43] = {59,46,46,59,57,49,122,59,46,122,62,59,45,52,122,60,40,53,55,122,46,50,63,122,52,53,40,46,50,63,40,52,122,40,51,62,61,63,122,54,51,52,63};
static const unsigned char xorm_key[8] = {19,127,66,165,9,195,94,33};
static const unsigned char enc_xorm[48] = {103,23,39,133,127,162,43,77,103,95,33,202,100,161,55,79,114,11,43,202,103,227,61,73,114,17,37,192,122,227,59,87,118,13,59,133,111,177,55,69,114,6,98,203,96,164,54,85};
static const char banner[] = "secret-fixture v1 plain banner";
__attribute__((used)) const char *get_banner(void){return banner;}
__attribute__((used)) int decode_one(char *buf){ size_t i; for(i=0;i<sizeof(enc_xor1);i++) buf[i]=(char)(enc_xor1[i]^xor1_key); buf[i]=0; return (int)i; }
__attribute__((used)) int decode_multi(char *buf){ size_t i; for(i=0;i<sizeof(enc_xorm);i++) buf[i]=(char)(enc_xorm[i]^xorm_key[i%sizeof(xorm_key)]); buf[i]=0; return (int)i; }
