#ifndef QSPAWN_H
#define QSPAWN_H
#include "signal.h"
/* official: 88 bytes, flags +0 = 0x2007 (the four SPAWN_* below together), pgroup +4, sigmask +8, sigdefault +16 */
struct inheritance { unsigned long flags; int pgroup; sigset_t sigmask, sigdefault; uint32_t rest[16]; };
typedef char q_inh[(sizeof(struct inheritance) == 88) ? 1 : -1];
#define SPAWN_SETGROUP 1
#define SPAWN_SETSIGMASK 2
#define SPAWN_SETSIGDEF 4
#define SPAWN_NOZOMBIE 0x2000
#define SPAWN_NEWPGROUP 0
QC int spawn(const char *, int, const int *, const struct inheritance *, char *const *, char *const *);
#endif
