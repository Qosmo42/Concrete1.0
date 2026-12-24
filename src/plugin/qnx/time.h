#ifndef QTIME_H
#define QTIME_H
typedef long time_t;
struct timespec { time_t tv_sec; long tv_nsec; };
#define CLOCK_MONOTONIC 2
#ifdef __cplusplus
extern "C" {
#endif
int clock_gettime(int, struct timespec *); time_t time(time_t *);
#ifdef __cplusplus
}
#endif
#endif
