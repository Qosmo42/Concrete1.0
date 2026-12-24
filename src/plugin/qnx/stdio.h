#ifndef QSTDIO_H
#define QSTDIO_H
#include "qdefs.h"
typedef struct q_file FILE;
QC FILE *fopen(const char *, const char *); QC int fclose(FILE *); QC int fscanf(FILE *, const char *, ...);
QC int snprintf(char *, size_t, const char *, ...) __attribute__((format(printf, 3, 4))); QC int rename(const char *, const char *);
#endif
