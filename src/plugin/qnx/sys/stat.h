#ifndef QSTAT_H
#define QSTAT_H
#include "../qdefs.h"
#include "../time.h"
/* official: st_size +8, st_mtime +32, st_mode +44 */
struct stat { uint32_t st_ino, st_ino_hi; int32_t st_size, st_size_hi; uint32_t st_dev, st_rdev, st_uid, st_gid;
  time_t st_mtime, st_atime, st_ctime; uint32_t st_mode, rest[16]; };
#define S_ISREG(m) (((m) & 0xf000) == 0x8000)
QC int stat(const char *, struct stat *);
typedef char q_stat1[(offsetof(struct stat, st_size) == 8 && offsetof(struct stat, st_mtime) == 32 && offsetof(struct stat, st_mode) == 44) ? 1 : -1];
#endif
