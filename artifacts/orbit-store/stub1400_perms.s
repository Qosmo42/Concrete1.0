    .extern K_DATA, K_TEXT, K_ALLPROC, K_SEC, K_ROOT, COMMON, ERRRET, UMASK
    .text
    .globl stub
stub:
    cmpl $0x14000000, %r14d
    jne err1400
    xorl %edi, %edi
    call UMASK
    lea K_DATA(%rip), %rax
    mov (%rax), %rax
    lea -0xce0000(%rax), %rcx
    lea K_TEXT(%rip), %rdx
    mov %rcx, (%rdx)

    lea 0x28d9ea0(%rax), %rcx
    lea K_ALLPROC(%rip), %rdx
    mov %rcx, (%rdx)

    lea 0xda4064(%rax), %rcx
    lea K_SEC(%rip), %rdx
    mov %rcx, (%rdx)

    lea 0x315b510(%rax), %rcx
    lea K_ROOT(%rip), %rdx
    mov %rcx, (%rdx)

    add $0x20a8878, %rax
    jmp common1400

err1400:
    jmp errret1400
    .set common1400, 0x6ec261
    .set errret1400, 0x6ec43b
