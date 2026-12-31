/* Recursion and mutual recursion. */
int fx_fact(int n) { return n <= 1 ? 1 : n * fx_fact(n - 1); }
int fx_fib(int n) { return n < 2 ? n : fx_fib(n - 1) + fx_fib(n - 2); }
int fx_is_odd(int n);
int fx_is_even(int n) { return n == 0 ? 1 : fx_is_odd(n - 1); }
int fx_is_odd(int n) { return n == 0 ? 0 : fx_is_even(n - 1); }
