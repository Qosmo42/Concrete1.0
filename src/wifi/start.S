/* Program entry for QNX 6.5 x86: what the system's own start code does. */
	.globl _start
_start:
	movl %edx, %ebx
	movl (%esp), %esi
	leal 4(%esp), %ecx
	leal (%ecx,%esi,4), %eax
	leal 4(%eax), %edi
	leal 8(%eax), %edx
	cmpl $0, 4(%eax)
	je 2f
1:	movl (%edx), %eax
	addl $4, %edx
	testl %eax, %eax
	jne 1b
2:	pushl %ebx
	pushl %edx
	pushl %edi
	pushl %ecx
	pushl %esi
	call _init_libc
	movl 4(%esp), %ecx
	movl (%esp), %esi
	andl $-16, %esp
	subl $8, %esp
	pushl %ecx
	pushl %esi
	call main
	subl $12, %esp
	pushl %eax
	call exit
	int3
	.section .note,"a",@note
	.long 4, 8, 3
	.ascii "QNX\0"
	.long 0, 0x1000
