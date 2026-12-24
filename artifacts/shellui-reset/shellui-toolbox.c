/*
 * shellui-toolbox.elf — reset SceShellUI and ask AniketosHEN's daemon to
 * re-inject the Toolbox into the respawned ShellUI.
 *
 * Sent raw to the jailbreak socksrv (TCP 9021) by host.py.  Uses the
 * AniketosHEN crit Unix socket (/system_tmp/onionhen/ipc/crit_service) and
 * the IPCMessage wire layout from AniketosHEN source/include/msg.hpp.
 */
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <sys/time.h>

#define CRIT_SOCK "/system_tmp/onionhen/ipc/crit_service"
#define IPC_MAGIC 0xDEADBABE
#define BREW_ENABLE_TOOLBOX 0x9000011u
#define BREW_RESTART_SHELLUI 0xDEAD0003u

struct ipc_message {
  int32_t magic;
  uint32_t cmd;
  int32_t error;
  char msg[4096];
};

static int send_full(int fd, const void *buf, size_t len) {
  const char *p = (const char *)buf;
  while (len > 0) {
    ssize_t n = send(fd, p, len, 0);
    if (n <= 0) return -1;
    p += n;
    len -= (size_t)n;
  }
  return 0;
}

static int recv_full(int fd, void *buf, size_t len) {
  char *p = (char *)buf;
  while (len > 0) {
    ssize_t n = recv(fd, p, len, 0);
    if (n <= 0) return -1;
    p += n;
    len -= (size_t)n;
  }
  return 0;
}

static int crit_call(uint32_t cmd, int timeout_s) {
  int fd = socket(AF_UNIX, SOCK_STREAM, 0);
  if (fd < 0) return -1;
  struct timeval tv = {timeout_s, 0};
  setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
  setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));

  struct sockaddr_un sa;
  memset(&sa, 0, sizeof(sa));
  sa.sun_family = AF_UNIX;
  strncpy(sa.sun_path, CRIT_SOCK, sizeof(sa.sun_path) - 1);
  if (connect(fd, (struct sockaddr *)&sa, sizeof(sa)) != 0) {
    close(fd);
    return -2;
  }

  struct ipc_message req;
  memset(&req, 0, sizeof(req));
  req.magic = IPC_MAGIC;
  req.cmd = cmd;
  req.error = 0;
  snprintf(req.msg, sizeof(req.msg), "{\"titleId\":\"ETAH00002\"}");
  if (send_full(fd, &req, sizeof(req)) != 0) {
    close(fd);
    return -3;
  }

  struct ipc_message rep;
  memset(&rep, 0, sizeof(rep));
  if (recv_full(fd, &rep, sizeof(rep)) != 0) {
    close(fd);
    return -4;
  }
  close(fd);
  return rep.error == 0 ? 0 : 1;
}

int main(void) {
  /* Ask the daemon to restart SceShellUI (reply is sent before the kill). */
  int r = crit_call(BREW_RESTART_SHELLUI, 5);
  if (r != 0)
    return 10;
  /* Let the system respawn ShellUI, then ask for Toolbox injection.  Early
     attempts fail fast if the old ShellUI is still gone; retry until the new
     ShellUI accepts the injection. */
  for (int i = 0; i < 30; i++) {
    sleep(1);
    if (crit_call(BREW_ENABLE_TOOLBOX, 55) == 0)
      return 0;
  }
  return 11;
}
