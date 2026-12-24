#ifndef QSIGNAL_H
#define QSIGNAL_H
#include "qdefs.h"
#define SIGSEGV 11
typedef int sig_atomic_t;
struct sigaction { void (*sa_handler)(int); int sa_flags; sigset_t sa_mask; };   /* official: 16 bytes */
QC int sigaction(int, const struct sigaction *, struct sigaction *); QC int sigemptyset(sigset_t *); QC int sigfillset(sigset_t *);
#endif
