#ifndef QPTHREAD_H
#define QPTHREAD_H
#include "qdefs.h"
typedef struct { uint32_t count, owner; } pthread_mutex_t;
#define PTHREAD_MUTEX_INITIALIZER { 0x80000000u, 0xffffffffu }
typedef struct { uint32_t r[32]; } pthread_attr_t;   /* room to spare */
typedef int pthread_t;
#define PTHREAD_CREATE_DETACHED 1
QC int pthread_mutex_lock(pthread_mutex_t *); QC int pthread_mutex_unlock(pthread_mutex_t *);
QC int pthread_attr_init(pthread_attr_t *); QC int pthread_attr_destroy(pthread_attr_t *); QC int pthread_attr_setdetachstate(pthread_attr_t *, int);
QC int pthread_create(pthread_t *, const pthread_attr_t *, void *(*)(void *), void *);
QC pthread_t pthread_self(void);
#endif
