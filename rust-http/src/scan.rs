#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DecimalError {
    Invalid,
    TooLarge,
}

pub fn backend_name() -> &'static str {
    #[cfg(http_nasm)]
    {
        if std::arch::is_x86_feature_detected!("avx2") {
            "NASM AVX2 + SSE2"
        } else {
            "NASM SSE2"
        }
    }
    #[cfg(not(http_nasm))]
    {
        "portable Rust"
    }
}

#[cfg(http_nasm)]
unsafe extern "C" {
    fn gyeol_http_header_end(ptr: *const u8, len: usize) -> usize;
    fn gyeol_http_header_end_avx2(ptr: *const u8, len: usize) -> usize;
    fn gyeol_http_valid_value(ptr: *const u8, len: usize) -> u32;
    fn gyeol_http_valid_value_avx2(ptr: *const u8, len: usize) -> u32;
    fn gyeol_http_decimal(ptr: *const u8, len: usize, limit: usize) -> usize;
}

#[cfg(http_nasm)]
pub fn header_end(data: &[u8]) -> Option<usize> {
    // SAFETY: both NASM routines receive the exact slice length. AVX2 is
    // entered only when CPU and OS support is detected, and each routine
    // checks its 35- or 19-byte window before reading it.
    let result = unsafe {
        if data.len() >= 35 && std::arch::is_x86_feature_detected!("avx2") {
            gyeol_http_header_end_avx2(data.as_ptr(), data.len())
        } else {
            gyeol_http_header_end(data.as_ptr(), data.len())
        }
    };
    (result != usize::MAX).then_some(result)
}

#[cfg(not(http_nasm))]
pub fn header_end(data: &[u8]) -> Option<usize> {
    reference_header_end(data)
}

#[cfg(any(not(http_nasm), test))]
fn reference_header_end(data: &[u8]) -> Option<usize> {
    data.windows(4)
        .position(|w| w == b"\r\n\r\n")
        .map(|i| i + 4)
}

#[cfg(http_nasm)]
pub fn valid_header_value(data: &[u8]) -> bool {
    // SAFETY: each routine reads only complete vector blocks and bounded tails.
    unsafe {
        if data.len() >= 32 && std::arch::is_x86_feature_detected!("avx2") {
            gyeol_http_valid_value_avx2(data.as_ptr(), data.len()) != 0
        } else {
            gyeol_http_valid_value(data.as_ptr(), data.len()) != 0
        }
    }
}

#[cfg(not(http_nasm))]
pub fn valid_header_value(data: &[u8]) -> bool {
    reference_header_value(data)
}

#[cfg(any(not(http_nasm), test))]
fn reference_header_value(data: &[u8]) -> bool {
    data.iter().all(|b| *b == b'\t' || (32..=126).contains(b))
}

pub fn bounded_decimal(data: &[u8], limit: usize) -> Result<usize, DecimalError> {
    // Reserve the two uppermost values as assembly error sentinels.
    assert!(limit <= usize::MAX - 2);
    #[cfg(http_nasm)]
    {
        // SAFETY: the routine reads precisely the supplied decimal byte slice
        // and checks both arithmetic overflow and the caller-provided limit.
        match unsafe { gyeol_http_decimal(data.as_ptr(), data.len(), limit) } {
            usize::MAX => Err(DecimalError::Invalid),
            value if value == usize::MAX - 1 => Err(DecimalError::TooLarge),
            value => Ok(value),
        }
    }
    #[cfg(not(http_nasm))]
    {
        reference_decimal(data, limit)
    }
}

#[cfg(any(not(http_nasm), test))]
fn reference_decimal(data: &[u8], limit: usize) -> Result<usize, DecimalError> {
    if data.is_empty() || !data.iter().all(u8::is_ascii_digit) {
        return Err(DecimalError::Invalid);
    }
    let mut result = 0usize;
    for byte in data {
        result = result
            .checked_mul(10)
            .and_then(|n| n.checked_add((byte - b'0') as usize))
            .filter(|&n| n <= limit)
            .ok_or(DecimalError::TooLarge)?;
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scans_every_boundary() {
        for len in 0..256 {
            let mut input = vec![b'x'; len];
            assert_eq!(header_end(&input), None);
            if len >= 4 {
                for pos in 0..=len - 4 {
                    input[pos..pos + 4].copy_from_slice(b"\r\n\r\n");
                    assert_eq!(header_end(&input), Some(pos + 4));
                    input[pos..pos + 4].fill(b'x');
                }
            }
        }
        assert_eq!(header_end(b"\r\n\r\n\r\n\r\n"), Some(4));
    }

    #[test]
    fn compares_every_header_byte_at_every_lane() {
        for len in [0, 1, 15, 16, 17, 31, 32, 33, 65] {
            let mut input = vec![b'x'; len];
            assert!(valid_header_value(&input));
            for pos in 0..len {
                for byte in 0..=255u8 {
                    input[pos] = byte;
                    assert_eq!(
                        valid_header_value(&input),
                        reference_header_value(&input),
                        "len={len}, pos={pos}, byte={byte}"
                    );
                }
                input[pos] = b'x';
            }
        }
    }

    #[test]
    fn decimal_matches_reference_including_overflow() {
        for text in [
            "",
            "0",
            "0000",
            "1",
            "16384",
            "16385",
            "18446744073709551615",
            "18446744073709551616",
            "999999999999x",
            "+1",
            "-1",
            "1,2",
            "12\t",
        ] {
            for limit in [0, 1, 9, 16384, usize::MAX - 2] {
                assert_eq!(
                    bounded_decimal(text.as_bytes(), limit),
                    reference_decimal(text.as_bytes(), limit),
                    "text={text:?}, limit={limit}"
                );
            }
        }
        for n in 0..100_000usize {
            let text = n.to_string();
            assert_eq!(
                bounded_decimal(text.as_bytes(), 16384),
                reference_decimal(text.as_bytes(), 16384)
            );
        }
    }

    #[test]
    fn randomized_against_rust_reference() {
        let mut rng = 0x7c91_e74d_1234_6789u64;
        let mut next = || {
            rng ^= rng << 13;
            rng ^= rng >> 7;
            rng ^= rng << 17;
            rng
        };
        for i in 0..20_000 {
            let len = (next() % 1024) as usize;
            let mut input: Vec<u8> = (0..len).map(|_| next() as u8).collect();
            if len >= 4 && i % 2 == 0 {
                let pos = (next() as usize) % (len - 3);
                input[pos..pos + 4].copy_from_slice(b"\r\n\r\n");
            }
            assert_eq!(header_end(&input), reference_header_end(&input));
            assert_eq!(valid_header_value(&input), reference_header_value(&input));
            #[cfg(http_nasm)]
            unsafe {
                let end = reference_header_end(&input).unwrap_or(usize::MAX);
                let valid = reference_header_value(&input);
                assert_eq!(gyeol_http_header_end(input.as_ptr(), input.len()), end);
                assert_eq!(
                    gyeol_http_valid_value(input.as_ptr(), input.len()) != 0,
                    valid
                );
                if std::arch::is_x86_feature_detected!("avx2") {
                    assert_eq!(gyeol_http_header_end_avx2(input.as_ptr(), input.len()), end);
                    assert_eq!(
                        gyeol_http_valid_value_avx2(input.as_ptr(), input.len()) != 0,
                        valid
                    );
                }
            }
            assert_eq!(
                bounded_decimal(&input, 16384),
                reference_decimal(&input, 16384)
            );
        }
    }

    #[cfg(all(http_nasm, target_os = "windows"))]
    #[test]
    fn guarded_page_detects_overreads() {
        use std::{ffi::c_void, ptr, slice};

        #[repr(C)]
        struct SystemInfo {
            processor: u32,
            page_size: u32,
            minimum_address: *mut c_void,
            maximum_address: *mut c_void,
            active_mask: usize,
            processors: u32,
            processor_type: u32,
            allocation_granularity: u32,
            processor_level: u16,
            processor_revision: u16,
        }

        #[link(name = "kernel32")]
        unsafe extern "system" {
            fn GetSystemInfo(info: *mut SystemInfo);
            fn VirtualAlloc(
                address: *mut c_void,
                size: usize,
                allocation: u32,
                protection: u32,
            ) -> *mut c_void;
            fn VirtualProtect(
                address: *mut c_void,
                size: usize,
                protection: u32,
                old: *mut u32,
            ) -> i32;
            fn VirtualFree(address: *mut c_void, size: usize, free_type: u32) -> i32;
        }

        // SAFETY: allocate two pages, protect the second as inaccessible, and
        // construct slices ending at the last accessible byte.
        unsafe {
            let mut info = std::mem::MaybeUninit::<SystemInfo>::uninit();
            GetSystemInfo(info.as_mut_ptr());
            let page = info.assume_init().page_size as usize;
            let memory = VirtualAlloc(ptr::null_mut(), page * 2, 0x3000, 0x04);
            assert!(!memory.is_null());
            let protected = memory.cast::<u8>().add(page);
            let mut old = 0;
            assert_ne!(VirtualProtect(protected.cast(), page, 0x01, &mut old), 0);
            for len in 1..=96 {
                let data = slice::from_raw_parts_mut(protected.sub(len), len);
                data.fill(b'1');
                assert_eq!(header_end(data), None);
                assert!(valid_header_value(data));
                assert_eq!(gyeol_http_header_end(data.as_ptr(), len), usize::MAX);
                assert_eq!(gyeol_http_valid_value(data.as_ptr(), len), 1);
                if std::arch::is_x86_feature_detected!("avx2") {
                    assert_eq!(gyeol_http_header_end_avx2(data.as_ptr(), len), usize::MAX);
                    assert_eq!(gyeol_http_valid_value_avx2(data.as_ptr(), len), 1);
                }
                assert_eq!(bounded_decimal(data, 16384), reference_decimal(data, 16384));
                if len >= 4 {
                    data[len - 4..].copy_from_slice(b"\r\n\r\n");
                    assert_eq!(header_end(data), Some(len));
                    assert!(!valid_header_value(data));
                }
            }
            assert_ne!(VirtualFree(memory, 0, 0x8000), 0);
        }
    }

    #[test]
    #[ignore = "microbenchmark; run in release mode"]
    fn benchmark_primitives() {
        use std::{hint::black_box, time::Instant};

        fn measure<T>(name: &str, bytes: usize, iterations: usize, mut f: impl FnMut() -> T) {
            let start = Instant::now();
            for _ in 0..iterations {
                black_box(f());
            }
            let elapsed = start.elapsed().as_secs_f64();
            println!(
                "{name}: {:.2} ns/call, {:.2} GB/s",
                elapsed * 1e9 / iterations as f64,
                bytes as f64 * iterations as f64 / elapsed / 1e9
            );
        }
        for size in [1024, 32768] {
            let mut data = vec![b'a'; size];
            data[size - 4..].copy_from_slice(b"\r\n\r\n");
            let iterations = 20_000;
            println!("header scan: {size} bytes");
            measure("NASM/SIMD dispatch", size, iterations, || {
                header_end(black_box(&data))
            });
            #[cfg(http_nasm)]
            {
                measure("NASM/SSE2", size, iterations, || unsafe {
                    let input = black_box(&data);
                    gyeol_http_header_end(input.as_ptr(), input.len())
                });
                if std::arch::is_x86_feature_detected!("avx2") {
                    measure("NASM/AVX2", size, iterations, || unsafe {
                        let input = black_box(&data);
                        gyeol_http_header_end_avx2(input.as_ptr(), input.len())
                    });
                }
            }
            measure("Rust reference", size, iterations, || {
                reference_header_end(black_box(&data))
            });
            data.fill(b'a');
            println!("header value validation: {size} bytes");
            measure("NASM/SIMD dispatch", size, iterations, || {
                valid_header_value(black_box(&data))
            });
            measure("Rust reference", size, iterations, || {
                reference_header_value(black_box(&data))
            });
        }
    }
}
