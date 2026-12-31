/* switch statements (compiled to comparison chains and jump tables). */
int fx_switch(int a) {
    switch (a) {
        case 0: return 10;
        case 1: return 20;
        case 2: return 35;
        case 3: return 47;
        default: return -1;
    }
}
int fx_dense(int a) {
    switch (a) {
        case 0: return 5;
        case 1: return 6;
        case 2: return 7;
        case 3: return 8;
        case 4: return 9;
        case 5: return 10;
        case 6: return 11;
        case 7: return 12;
        default: return 0;
    }
}
