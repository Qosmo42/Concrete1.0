#ifndef QDEFS_H
#define QDEFS_H
#include <stddef.h>
#include <stdint.h>
#ifdef __cplusplus
#define QC extern "C"
#else
#define QC
#endif
typedef int ssize_t;
typedef struct { uint32_t bits[2]; } sigset_t;      /* official: inheritance.sigmask +8, .sigdefault +16 */
#endif
