/* Minimal ELF64 entry point for the -nostdlib executable build. Calls main and
 * exits through the exit_group syscall, so no C runtime is linked in. */
        .text
        .globl _start
        .type _start, @function
_start:
        xor     %rbp, %rbp
        and     $-16, %rsp
        call    main
        mov     %eax, %edi
        mov     $231, %eax          /* exit_group */
        syscall
        hlt
        .size _start, .-_start
        .section .note.GNU-stack,"",@progbits
