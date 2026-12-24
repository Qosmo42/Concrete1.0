/* local TCP sockets that never wait; 0 = nothing now, negative = over */
#ifndef SOCK_H
#define SOCK_H
int sock_listen(int port);
int sock_accept(int l);
int sock_recv(int s, void *b, unsigned n);
int sock_send(int s, const void *b, unsigned n);
void sock_close(int s);
#endif
