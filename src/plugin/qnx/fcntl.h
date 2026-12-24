#ifndef QFCNTL_H
#define QFCNTL_H
#include "qdefs.h"
#define O_RDONLY 0
#define O_WRONLY 1
#define O_RDWR 2
#define O_APPEND 8
#define O_CREAT 0x100
#define O_TRUNC 0x200
QC int open(const char *, int, ...);
#endif
