use std::{env, path::PathBuf, process::Command};

fn main() {
    println!("cargo:rerun-if-changed=asm/http_x86_64.asm");
    println!("cargo:rerun-if-env-changed=NASM");
    println!("cargo:rustc-check-cfg=cfg(http_nasm)");

    let arch = env::var("CARGO_CFG_TARGET_ARCH").expect("target architecture");
    let os = env::var("CARGO_CFG_TARGET_OS").expect("target OS");
    if arch != "x86_64" || !matches!(os.as_str(), "windows" | "linux") {
        return; // Portable Rust backend for other targets.
    }

    let format = if os == "windows" { "win64" } else { "elf64" };
    let object = PathBuf::from(env::var_os("OUT_DIR").expect("OUT_DIR")).join("http_x86_64.o");
    let assembler = env::var_os("NASM").unwrap_or_else(|| "nasm".into());
    let status = Command::new(assembler)
        .args(["-f", format, "-o"])
        .arg(&object)
        .arg("asm/http_x86_64.asm")
        .status()
        .expect("NASM must be installed to build the x86-64 HTTP engine");
    assert!(status.success(), "NASM failed to assemble HTTP primitives");
    println!("cargo:rustc-link-arg={}", object.display());
    println!("cargo:rustc-cfg=http_nasm");
}
