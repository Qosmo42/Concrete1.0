/*
 * BINORYX source fixture 62: linked lists and a binary search tree.
 *
 * Index-based lists over a static pool, a real pointer list built from a
 * pool, reversal, sorted insertion, deletion, and BST insertion with
 * recursive inorder traversal. No malloc: pools are module-private and
 * rebuilt on every call.
 */

struct inode {
    int val;
    int next;
};

struct pnode {
    int val;
    struct pnode *next;
};

static struct inode pool[32];
static struct pnode ppool[32];

static int build_list(int seed, int n)
{
    int head = -1;
    int i;

    for (i = 0; i < n; i++) {
        pool[i].val = (int)(((unsigned)seed >> (i & 15)) & 0xFFu) + i;
        pool[i].next = head;
        head = i;
    }
    return head;
}

static unsigned list_hash(int head)
{
    unsigned acc = 0;
    int cur = head;
    int guard = 0;

    while (cur >= 0 && guard < 64) {
        acc = acc * 31u + (unsigned)pool[cur].val;
        cur = pool[cur].next;
        guard++;
    }
    return acc + (unsigned)guard;
}

int fx_list_build_hash(int a)
{
    int n = (int)((unsigned)a & 15u) + 1;
    int head = build_list(a, n);

    return (int)list_hash(head);
}

int fx_list_reverse(int a)
{
    int n = (int)((unsigned)a & 15u) + 1;
    int head = build_list(a, n);
    int prev = -1;
    int cur = head;

    while (cur >= 0) {
        int nxt = pool[cur].next;

        pool[cur].next = prev;
        prev = cur;
        cur = nxt;
    }
    return (int)list_hash(prev);
}

int fx_list_insert_sorted(int a, int b)
{
    int n = 10;
    int head = -1;
    int i;

    /* insert values in seed order into a sorted list */
    for (i = 0; i < n; i++) {
        int v = (int)(((unsigned)a >> (i & 15)) & 0x3Fu);
        int *link = &head;

        pool[i].val = v;
        while (*link >= 0 && pool[*link].val < v)
            link = &pool[*link].next;
        pool[i].next = *link;
        *link = i;
    }
    {
        int v = (int)((unsigned)b & 0x3Fu);
        int *link = &head;

        pool[n].val = v;
        while (*link >= 0 && pool[*link].val < v)
            link = &pool[*link].next;
        pool[n].next = *link;
        *link = n;
    }
    return (int)list_hash(head);
}

int fx_list_delete(int a, int b)
{
    int n = (int)((unsigned)a & 15u) + 4;
    int head = build_list(a, n);
    int want = pool[(unsigned)b % (unsigned)n].val;
    int *link = &head;
    int removed = 0;

    while (*link >= 0) {
        if (pool[*link].val == want) {
            *link = pool[*link].next;
            removed++;
        } else {
            link = &pool[*link].next;
        }
    }
    return (int)list_hash(head) + removed * 100000;
}

int fx_ptr_list(int a)
{
    struct pnode *head = 0;
    struct pnode *cur;
    unsigned acc = 0;
    int i;
    int n = (int)((unsigned)a & 15u) + 1;

    for (i = 0; i < n; i++) {
        ppool[i].val = (int)(((unsigned)a >> (i & 15)) & 0xFFu) * 3 + i;
        ppool[i].next = head;
        head = &ppool[i];
    }
    for (cur = head; cur != 0; cur = cur->next)
        acc = acc * 17u + (unsigned)cur->val;
    return (int)acc;
}

int fx_ptr_list_reverse(int a)
{
    struct pnode *head = 0;
    struct pnode *prev = 0;
    struct pnode *cur;
    unsigned acc = 0;
    int i;
    int n = (int)((unsigned)a & 15u) + 1;

    for (i = 0; i < n; i++) {
        ppool[i].val = i * 11 + (a & 0xF);
        ppool[i].next = head;
        head = &ppool[i];
    }
    cur = head;
    while (cur != 0) {
        struct pnode *nxt = cur->next;

        cur->next = prev;
        prev = cur;
        cur = nxt;
    }
    for (cur = prev; cur != 0; cur = cur->next)
        acc = acc * 19u + (unsigned)cur->val;
    return (int)acc;
}

/* BST over a pool: left/right are pool indices, -1 is null. */
struct tnode {
    int val;
    int left;
    int right;
};

static struct tnode tpool[32];
static int tcount;

static int bst_insert(int root, int v)
{
    int node;

    if (root < 0) {
        node = tcount++;
        tpool[node].val = v;
        tpool[node].left = -1;
        tpool[node].right = -1;
        return node;
    }
    if (v < tpool[root].val)
        tpool[root].left = bst_insert(tpool[root].left, v);
    else if (v > tpool[root].val)
        tpool[root].right = bst_insert(tpool[root].right, v);
    return root;
}

static unsigned bst_inorder(int root, unsigned acc)
{
    if (root < 0)
        return acc;
    acc = bst_inorder(tpool[root].left, acc);
    acc = acc * 23u + (unsigned)tpool[root].val;
    acc = bst_inorder(tpool[root].right, acc);
    return acc;
}

static int bst_height(int root)
{
    int l, r;

    if (root < 0)
        return 0;
    l = bst_height(tpool[root].left);
    r = bst_height(tpool[root].right);
    return (l > r ? l : r) + 1;
}

int fx_bst_build(int a)
{
    int root = -1;
    int i;

    tcount = 0;
    for (i = 0; i < 16; i++)
        root = bst_insert(root, (int)(((unsigned)a >> (i & 15)) & 0x3Fu) + i * 2);
    return (int)bst_inorder(root, 0) + bst_height(root) * 100000 + tcount;
}
