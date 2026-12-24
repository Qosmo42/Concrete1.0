#ifndef QSIGNAL_H
#define QSIGNAL_H
#define SIGHUP 1
#define SIGINT 2
#define SIGTERM 15
typedef int sig_atomic_t;
void (*signal(int, void (*)(int)))(int);
#endif
