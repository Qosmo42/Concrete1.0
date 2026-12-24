#ifndef ARCH_CC_H
#define ARCH_CC_H
#include <stdint.h>
#include <stddef.h>
int printf(const char *, ...);
#define LWIP_NO_INTTYPES_H 1
#define LWIP_NO_CTYPE_H 1
#define LWIP_NO_UNISTD_H 1
#define LWIP_PLATFORM_DIAG(x) do { printf x; } while (0)
#define LWIP_PLATFORM_ASSERT(x) do { printf("lwip: %s\n", x); } while (0)
#define LWIP_RAND() compat_rand()
unsigned compat_rand(void);
#endif
