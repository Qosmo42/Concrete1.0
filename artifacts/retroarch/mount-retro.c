#include <stdio.h>
#include <string.h>
#include <errno.h>
#include <sys/mount.h>
#include <sys/uio.h>
#include <sys/stat.h>
#include <unistd.h>
#define IOVEC_ENTRY(x) {(void *)(x), ((const char *)(x) == NULL ? 0u : (size_t)(strlen((const char *)(x)) + 1u))}
#define IOVEC_SIZE(x) (sizeof(x) / sizeof(struct iovec))
int main(void){
  const char *src="/data/homebrew/PPSA99169";
  const char *dst="/system_ex/app/PPSA99169";
  FILE *f=fopen("/data/mount-retro.log","a");
  struct stat st;
  int already = stat("/system_ex/app/PPSA99169/eboot.bin",&st)==0;
  int r=-1,e=0;
  if(!already){
    mkdir(dst,0755);
    struct iovec iov[] = {
      IOVEC_ENTRY("fstype"), IOVEC_ENTRY("nullfs"),
      IOVEC_ENTRY("from"), IOVEC_ENTRY(src),
      IOVEC_ENTRY("fspath"), IOVEC_ENTRY(dst),
    };
    errno=0; r=nmount(iov, IOVEC_SIZE(iov), 0); e=errno;
  }
  if(f){ fprintf(f,"mount-retro already=%d nmount=%d errno=%d eboot=%d\n",already,r,e,stat("/system_ex/app/PPSA99169/eboot.bin",&st)==0); fclose(f); }
  return 0;
}
