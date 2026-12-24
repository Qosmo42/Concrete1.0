#ifndef QTIME_H
#define QTIME_H
struct timespec { int tv_sec; long tv_nsec; };
#define CLOCK_MONOTONIC 2
int clock_gettime(int, struct timespec *);
#endif
