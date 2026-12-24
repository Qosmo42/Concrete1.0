#ifndef QUNISTD_H
#define QUNISTD_H
#include "qdefs.h"
#define F_OK 0
#define R_OK 4
QC int access(const char *, int); QC int close(int); QC int read(int, void *, size_t); QC int write(int, const void *, size_t);
QC int unlink(const char *); QC int usleep(unsigned); QC unsigned sleep(unsigned);
#endif
