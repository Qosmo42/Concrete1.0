#ifndef QDIRENT_H
#define QDIRENT_H
#include "qdefs.h"
typedef struct q_dir DIR;
struct dirent { uint32_t d_ino[2], d_offset[2]; int16_t d_reclen, d_namelen; char d_name[1]; };  /* official: d_name +20 */
typedef char q_dirent[(offsetof(struct dirent, d_name) == 20) ? 1 : -1];
QC DIR *opendir(const char *); QC struct dirent *readdir(DIR *); QC int closedir(DIR *);
#endif
