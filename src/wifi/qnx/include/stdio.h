/* The few C library declarations our program uses on QNX 6.5 x86, written from its binary interface (libc.so.3). */
#ifndef QSTDIO_H
#define QSTDIO_H
#include <stddef.h>
#include <stdarg.h>
typedef struct compat_file FILE;
#define stdout ((FILE *)0)   /* only for fflush(): flushes everything */
int printf(const char *, ...); int snprintf(char *, size_t, const char *, ...); int vsnprintf(char *, size_t, const char *, va_list);
FILE *fopen(const char *, const char *); size_t fread(void *, size_t, size_t, FILE *); int fclose(FILE *); int fflush(FILE *);
#endif
