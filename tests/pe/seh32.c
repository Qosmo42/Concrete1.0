/* PE32 SEH fixture: a hand-written fs:[0] registration chain, the shape
 * MSVC emits for __try/__except. The lifter must report the SEH chain by
 * name (not lift it) while still reconstructing the body around it.
 * SPDX-License-Identifier: MIT */
__declspec(dllexport) int seh_deref(int *p);
__asm__(
    ".globl _seh_deref\n"
    "_seh_deref:\n"
    "    push %ebp\n"
    "    mov %esp, %ebp\n"
    "    push $seh_handler\n"          /* handler address */
    "    push %fs:0\n"                 /* previous chain head */
    "    mov %esp, %fs:0\n"            /* register this frame */
    "    mov 8(%ebp), %eax\n"
    "    mov (%eax), %eax\n"           /* the protected dereference */
    "    inc %eax\n"
    "    pop %fs:0\n"                  /* unregister */
    "    add $4, %esp\n"
    "    pop %ebp\n"
    "    ret\n"
    "seh_handler:\n"
    "    xor %eax, %eax\n"             /* ExceptionContinueSearch-ish stub */
    "    ret\n");
