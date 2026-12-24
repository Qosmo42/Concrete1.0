#ifndef QSTRING_H
#define QSTRING_H
#include "qdefs.h"
QC void *memset(void *, int, size_t); QC int memcmp(const void *, const void *, size_t); QC void *memchr(const void *, int, size_t);
QC void *memcpy(void *, const void *, size_t);
QC size_t strlen(const char *); QC int strcmp(const char *, const char *); QC int strncmp(const char *, const char *, size_t);
QC char *strcpy(char *, const char *); QC char *strstr(const char *, const char *); QC char *strchr(const char *, int);
#endif
