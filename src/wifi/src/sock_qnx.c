/* sock.h with QNX's libsocket.so.3 (BSD binary interface), declared here */
#include "sock.h"
int socket(int, int, int); int bind(int, const void *, unsigned); int listen(int, int); int accept(int, void *, unsigned *);
int recv(int, void *, unsigned, int); int send(int, const void *, unsigned, int); int setsockopt(int, int, int, const void *, unsigned);
int fcntl(int, int, ...); int close(int); int *__get_errno_ptr(void); void (*signal(int, void (*)(int)))(int);
#define EAGAIN 11
static int fix(int s) { int one = 1, size = 262144; fcntl(s, 4, 0x80 /* O_NONBLOCK */ | 2); setsockopt(s, 6, 1, &one, sizeof one); setsockopt(s, 0xffff, 0x1001, &size, sizeof size); return s; }
int sock_listen(int port)
{
    unsigned char a[16] = { 16, 2, (unsigned char)(port >> 8), (unsigned char)port, 127, 0, 0, 1 };
    int s = socket(2, 1, 0), one = 1;
    signal(13, (void (*)(int))1);
    if (s < 0) return -1;
    setsockopt(s, 0xffff, 4, &one, sizeof one);
    if (bind(s, a, 16) || listen(s, 2)) { close(s); return -1; }
    return fix(s);
}
int sock_accept(int l) { int s = accept(l, 0, 0); return s < 0 ? -1 : fix(s); }
static int result(int r, int zero_ends) { if (r > 0) return r; if (!r) return zero_ends ? -1 : 0; return *__get_errno_ptr() == EAGAIN ? 0 : -1; }
int sock_recv(int s, void *b, unsigned n) { return n ? result(recv(s, b, n, 0), 1) : 0; }
int sock_send(int s, const void *b, unsigned n) { return n ? result(send(s, b, n, 0), 0) : 0; }
void sock_close(int s) { close(s); }
