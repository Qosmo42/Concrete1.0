#ifndef QPROCFS_H
#define QPROCFS_H
#include "../qdefs.h"
/* official: 48 bytes, vaddr +0, size +8, flags +16 */
typedef struct { uint64_t vaddr, size; uint32_t flags, rest[7]; } procfs_mapinfo;
typedef char q_mapinfo[(sizeof(procfs_mapinfo) == 48) ? 1 : -1];
#define DCMD_PROC_MAPINFO 0x40300802
QC int devctl(int, int, void *, size_t, int *);
#endif
