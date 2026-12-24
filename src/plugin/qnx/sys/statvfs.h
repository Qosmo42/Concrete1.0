#ifndef QSTATVFS_H
#define QSTATVFS_H
#include "../qdefs.h"
/* official: f_bsize +0, f_frsize +4, f_blocks +8, f_bavail +24 (low words used) */
struct statvfs { uint32_t f_bsize, f_frsize, f_blocks, f_blocks_hi, f_bfree, f_bfree_hi, f_bavail, f_bavail_hi, rest[32]; };
QC int statvfs(const char *, struct statvfs *);
#endif
