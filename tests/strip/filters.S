/* filters.S — a call target that must NOT become a function, twice over.
 *
 *   interior_label  is an instruction boundary inside real_a (the shape of a
 *                   computed-goto label or a shared epilogue);
 *   mid_insn        is one byte into real_a's `mov $0x12345678, %eax`.
 *
 * A pass that accepts every direct call target reports four functions here
 * (entry, real_a, interior_label, mid_insn) and decompiles real_a twice, once
 * from its real start and once from the middle. A pass that validates against
 * the decoder reports two: the entry point and real_a.
 *
 * real_a is hidden so the call from _start is direct instead of going through
 * the PLT, which would hide the target behind a thunk.
 */
        .text
        .globl _start
        .type _start, @function
_start:
        xor     %ebp, %ebp
        call    real_a
        call    interior_label
        call    mid_insn
        xor     %edi, %edi
        mov     $231, %eax
        syscall
        .size _start, .-_start

        .hidden real_a
        .globl real_a
        .type real_a, @function
real_a:
        push    %rbp
        mov     %rsp, %rbp
        mov     $0x12345678, %eax
        .set    mid_insn, real_a + 5          /* second byte of the mov */
        add     $1, %eax
        .set    interior_label, real_a + 9    /* an instruction boundary */
        pop     %rbp
        ret
        .size real_a, .-real_a

        .section .note.GNU-stack,"",@progbits
