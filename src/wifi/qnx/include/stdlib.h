#ifndef QSTDLIB_H
#define QSTDLIB_H
#include <stddef.h>
void *malloc(size_t); void *calloc(size_t, size_t); void free(void *); void exit(int); char *getenv(const char *); int atoi(const char *); int rand(void);
void qsort(void *, size_t, size_t, int (*)(const void *, const void *));
#endif
