#ifndef QSETJMP_H
#define QSETJMP_H
typedef struct { unsigned r[16]; } sigjmp_buf[1];      /* official: 64 bytes; __sigjmp_prolog(env, save), then _setjmp(env) */
#ifdef __cplusplus
extern "C" {
#endif
void __sigjmp_prolog(sigjmp_buf, int); int _setjmp(sigjmp_buf) __attribute__((returns_twice)); void siglongjmp(sigjmp_buf, int) __attribute__((noreturn));
#ifdef __cplusplus
}
#endif
#define sigsetjmp(env, save) (__sigjmp_prolog(env, save), _setjmp(env))
#endif
