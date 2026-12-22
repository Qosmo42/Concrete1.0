; x86-64 HTTP parsing primitives for the Rust gateway.
; Arguments follow the Windows x64 ABI (COFF) or System V ABI (ELF).
; Only volatile integer and XMM registers are modified.
; SSE2 is baseline on x86-64. No instruction reads past the caller's slice.

bits 64
default rel

%ifidn __OUTPUT_FORMAT__, win64
    %define ARG_PTR rcx
    %define ARG_LEN rdx
    %define ARG_LIMIT r8
    section .rdata align=32
%else
    %define ARG_PTR rdi
    %define ARG_LEN rsi
    %define ARG_LIMIT rdx
    section .rodata align=32
%endif

align 16
cr_bytes:   times 16 db 13
lf_bytes:   times 16 db 10
tab_bytes:  times 16 db 9
low_bytes:  times 16 db 32
high_bytes: times 16 db 126
align 32
cr_bytes32:   times 32 db 13
lf_bytes32:   times 32 db 10
tab_bytes32:  times 32 db 9
low_bytes32:  times 32 db 32
high_bytes32: times 32 db 126

section .text

global gyeol_http_header_end
global gyeol_http_valid_value
global gyeol_http_decimal
global gyeol_http_header_end_avx2
global gyeol_http_valid_value_avx2

; usize gyeol_http_header_end(const u8 *ptr, usize len)
; Return the exclusive offset of the first CR LF CR LF, or SIZE_MAX.
; A 16-lane block of candidate offsets requires 19 accessible bytes:
; the last candidate starts at offset 15 and ends at offset 18.
align 16
gyeol_http_header_end:
    cmp ARG_LEN, 4
    jb .not_found
    sub ARG_LEN, 3              ; count of legal candidate offsets
    xor eax, eax                ; current candidate offset
    cmp ARG_LEN, 16
    jb .tail
    movdqa xmm4, [cr_bytes]
    movdqa xmm5, [lf_bytes]

align 16
.vector:
    movdqu xmm0, [ARG_PTR + rax]
    movdqu xmm1, [ARG_PTR + rax + 1]
    movdqu xmm2, [ARG_PTR + rax + 2]
    movdqu xmm3, [ARG_PTR + rax + 3]
    pcmpeqb xmm0, xmm4
    pcmpeqb xmm1, xmm5
    pcmpeqb xmm2, xmm4
    pcmpeqb xmm3, xmm5
    pand xmm0, xmm1
    pand xmm2, xmm3
    pand xmm0, xmm2
    pmovmskb r8d, xmm0
    test r8d, r8d
    jnz .vector_found
    add rax, 16
    sub ARG_LEN, 16
    cmp ARG_LEN, 16
    jae .vector

.tail:
    test ARG_LEN, ARG_LEN
    jz .not_found
.scalar:
    cmp dword [ARG_PTR + rax], 0x0a0d0a0d
    je .found
    inc rax
    dec ARG_LEN
    jnz .scalar
.not_found:
    mov rax, -1
    ret

.vector_found:
    bsf r8d, r8d                ; earliest matching lane
    add rax, r8
.found:
    add rax, 4
    ret

; u32 gyeol_http_valid_value(const u8 *ptr, usize len)
; Accept HTAB and visible ASCII (0x20..0x7e). Reject controls, DEL,
; and non-ASCII bytes. Empty header values are valid.
align 16
gyeol_http_valid_value:
    cmp ARG_LEN, 16
    jb .tail
    movdqa xmm4, [low_bytes]
    movdqa xmm5, [high_bytes]
align 16
.vector:
    movdqu xmm0, [ARG_PTR]
    movdqa xmm1, xmm0
    movdqa xmm2, xmm0
    pmaxub xmm1, xmm4           ; x >= 0x20 iff max(x,0x20) == x
    pminub xmm2, xmm5           ; x <= 0x7e iff min(x,0x7e) == x
    pcmpeqb xmm1, xmm0
    pcmpeqb xmm2, xmm0
    pand xmm1, xmm2
    pcmpeqb xmm0, [tab_bytes]  ; HTAB is admitted separately
    por xmm1, xmm0
    pmovmskb eax, xmm1
    cmp eax, 0xffff
    jne .invalid
    add ARG_PTR, 16
    sub ARG_LEN, 16
    cmp ARG_LEN, 16
    jae .vector
.tail:
    test ARG_LEN, ARG_LEN
    jz .valid
.scalar:
    movzx eax, byte [ARG_PTR]
    cmp al, 9
    je .next
    cmp al, 32
    jb .invalid
    cmp al, 126
    ja .invalid
.next:
    inc ARG_PTR
    dec ARG_LEN
    jnz .scalar
.valid:
    mov eax, 1
    ret
.invalid:
    xor eax, eax
    ret

; usize gyeol_http_decimal(const u8 *ptr, usize len, usize limit)
; Parse a nonempty decimal byte string, returning:
; 0..limit: success; SIZE_MAX: invalid; SIZE_MAX-1: above limit.
; Even after exceeding the bound, validate the rest of the digits so malformed
; syntax is still distinguished from a syntactically valid huge number.
align 16
gyeol_http_decimal:
    mov r9, ARG_PTR
    mov r10, ARG_LEN
%ifnidn __OUTPUT_FORMAT__, win64
    mov r8, ARG_LIMIT
%endif
    test r10, r10
    jz .invalid
    xor eax, eax
    mov r11d, 10
align 16
.digit:
    movzx ecx, byte [r9]
    sub ecx, '0'
    cmp ecx, 9
    ja .invalid
    mul r11                    ; unsigned 64-bit product RDX:RAX
    test rdx, rdx
    jnz .overflow
    add rax, rcx
    jc .overflow
    cmp rax, r8
    ja .overflow
    inc r9
    dec r10
    jnz .digit
    ret
.overflow:
    inc r9
    dec r10
    jz .too_large
.check_remaining:
    movzx ecx, byte [r9]
    sub ecx, '0'
    cmp ecx, 9
    ja .invalid
    inc r9
    dec r10
    jnz .check_remaining
.too_large:
    mov rax, -2
    ret
.invalid:
    mov rax, -1
    ret

; AVX2 variants. They are called only after Rust's CPU/OS feature detection.
; 32 legal candidate positions require 35 accessible input bytes.
align 16
gyeol_http_header_end_avx2:
    cmp ARG_LEN, 35
    jb gyeol_http_header_end
    sub ARG_LEN, 3
    xor eax, eax
    vmovdqa ymm4, [cr_bytes32]
    vmovdqa ymm5, [lf_bytes32]
align 16
.vector:
    vmovdqu ymm0, [ARG_PTR + rax]
    vmovdqu ymm1, [ARG_PTR + rax + 1]
    vmovdqu ymm2, [ARG_PTR + rax + 2]
    vmovdqu ymm3, [ARG_PTR + rax + 3]
    vpcmpeqb ymm0, ymm0, ymm4
    vpcmpeqb ymm1, ymm1, ymm5
    vpcmpeqb ymm2, ymm2, ymm4
    vpcmpeqb ymm3, ymm3, ymm5
    vpand ymm0, ymm0, ymm1
    vpand ymm2, ymm2, ymm3
    vpand ymm0, ymm0, ymm2
    vpmovmskb r8d, ymm0
    test r8d, r8d
    jnz .vector_found
    add rax, 32
    sub ARG_LEN, 32
    cmp ARG_LEN, 32
    jae .vector
    ; Leave AVX mode before entering the scalar tail or returning to Rust.
    vzeroupper
    test ARG_LEN, ARG_LEN
    jz .not_found
.scalar:
    cmp dword [ARG_PTR + rax], 0x0a0d0a0d
    je .found
    inc rax
    dec ARG_LEN
    jnz .scalar
.not_found:
    mov rax, -1
    ret
.vector_found:
    bsf r8d, r8d
    add rax, r8
    vzeroupper
.found:
    add rax, 4
    ret

align 16
gyeol_http_valid_value_avx2:
    cmp ARG_LEN, 32
    jb gyeol_http_valid_value
    vmovdqa ymm4, [low_bytes32]
    vmovdqa ymm5, [high_bytes32]
align 16
.vector:
    vmovdqu ymm0, [ARG_PTR]
    vpmaxub ymm1, ymm0, ymm4
    vpminub ymm2, ymm0, ymm5
    vpcmpeqb ymm1, ymm1, ymm0
    vpcmpeqb ymm2, ymm2, ymm0
    vpand ymm1, ymm1, ymm2
    vpcmpeqb ymm0, ymm0, [tab_bytes32]
    vpor ymm1, ymm1, ymm0
    vpmovmskb eax, ymm1
    cmp eax, -1
    jne .vector_invalid
    add ARG_PTR, 32
    sub ARG_LEN, 32
    cmp ARG_LEN, 32
    jae .vector
    vzeroupper
    ; The SSE2 routine already implements bounds-checked short blocks and tails.
    jmp gyeol_http_valid_value
.vector_invalid:
    vzeroupper
    xor eax, eax
    ret

%ifidn __OUTPUT_FORMAT__, elf64
section .note.GNU-stack noalloc noexec nowrite progbits
%endif
