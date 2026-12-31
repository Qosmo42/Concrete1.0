/* Global state and initialised data. */
int g_counter = 0;
static int g_table[4] = {1, 2, 3, 4};

int fx_bump(int a) { g_counter += a; return g_counter; }
int fx_read_global(void) { return g_counter; }
int fx_table_sum(void) { return g_table[0] + g_table[1] + g_table[2] + g_table[3]; }
