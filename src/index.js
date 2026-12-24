#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const { exit } = process;

// ------------------------- CLI parsing -------------------------

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      args[k] = argv[++i];
    } else {
      // first non-flag arg is the input file
      if (!args._input) args._input = a;
    }
  }
  return args;
}

// ------------------------- Frontend normalizer -------------------------

/**
 * Reads the plain‑text spec and returns a normalized string.
 * In a full implementation this would do syntax checking, etc.
 */
function readSpec(inputPath) {
  if (!fs.existsSync(inputPath)) {
    console.error(`❌ File not found: ${inputPath}`);
    exit(1);
  }
  const raw = fs.readFileSync(inputPath, "utf8");
  // Basic trim + collapse whitespace
  return raw.replace(/\s+/g, " ").trim();
}

// ------------------------- LLM codegen (OpenAI‑compatible) -------------------------

/**
 * Calls an OpenAI‑compatible model to emit GAS assembly.
 * Currently a stub that returns a tiny hello‑world example.
 * Replace with real HTTP call to `$BASE/v1/chat/completions` when keys are available.
 */
async function codegenAssembly(spec) {
  // ---- STUB ----
  // In production this would be an HTTP POST to an OpenAI‑compatible endpoint.
  // Example body: { model: "gpt-4o", messages: [{role:"user",content:`Emit AArch64 GAS assembly that ${spec}`}] }
  // For now return a minimal example that prints “Hello, SupaLang!” using the `write` syscall.
  return `
/* SupaLang generated – stub assembly */
.global _start
_start:
  // openat(AT_FDCWD, "/tmp/out.txt", O_WRONLY|O_CREAT|O_TRUNC, 0644) -> fd
  mov x8, #0x2     // sys_openat
  mov x0, #0x0     // dirfd = AT_FDCWD
  lea x1, .filename   // pathname
  mov x2, #0x101   // O_WRONLY|O_CREAT|O_TRUNC
  mov x3, #0x40    // mode=0644
  ecall

  // write(fd, buffer, count) -> bytes written
  mov x0, x8       // fd
  mov x1, .msg       // buffer address
  mov x2, .msg_len   // length
  mov x8, #0x4     // sys_write
  ecall

  // exit(0)
  mov x8, #0x1     // sys_exit
  xor x0, x0       // exit code 0
  ecall

.data
.filename: .ascii "/tmp/supalang_out.txt"
.msg: .ascii "Hello, SupaLang!\n"
.msg_len = .msg_end - .msg
.msg_end:
  /* End of generated stub */
`.trim();
  // ------------
}

// ------------------------- Guard model validation -------------------------

/**
 * Stub guard: just checks for obvious forbidden patterns in the emitted assembly.
 * Returns { ok: boolean, reason?: string }.
 */
function guardAssembly(asm) {
  const forbidden = ["/open", "/socket", "execve", "system(", "ptrace"];
  for (const p of forbidden) {
    if (asm.includes(p)) return { ok: false, reason: `Forbidden pattern "${p}" found` };
  }
  return { ok: true };
}

// ------------------------- Sandboxed build (GAS → binary) -------------------------

/**
 * Assembles GAS syntax with `as` and links with `ld`.
 * If `as` is not available we fall back to a no‑op and mark the binary as needs‑rebuild.
 */
function buildBinary(asmText, outPath) {
  // Try to write the asm to a temp file
  const asmPath = `/tmp/supa_${Date.now()}.s`;
  fs.writeFileSync(asmPath, asmText, "utf8");

  try {
    const objPath = `/tmp/supa_${Date.now()}.o`;
    // Assemble
    execSync(`as -o "${objPath}" "${asmPath}"`, { stdio: "inherit" });
    // Link
    execSync(`ld -o "${outPath}" "${objPath}"`, { stdio: "inherit" });
    // Cleanup
    try { fs.unlinkSync(asmPath); } catch (_) {}
    try { fs.unlinkSync(objPath); } catch (_) {}
    return true;
  } catch (e) {
    try { fs.unlinkSync(asmPath); } catch (_) {}
    try { fs.unlinkSync(`/tmp/supa_${Date.now()}.o`); } catch (_) {}
    console.error("❌ Build failed (as/ld not available or error):", e.message);
    return false;
  }
}

// ------------------------- Runner (execute binary) -------------------------

/**
 * Runs the built binary with a wall‑clock timeout.
 * Returns { stdout: string, stderr: string, exitCode: number }.
 */
function runBinary(binaryPath, timeoutMs = 10_000) {
  return new Promise((resolve) => {
    const proc = execSync(binaryPath, {
      timeout: timeoutMs,
      // strip trailing newlines from child output so we can display cleanly
      maxBuffer: 10 * 1024 * 1024,
    });
    resolve({
      stdout: typeof proc === "string" ? proc : String(proc),
      stderr: "",
      exitCode: 0,
    });
  }).catch((err) => {
    // timeout or other error
    return {
      stdout: err.stdout ?? "",
      stderr: err.stderr ?? err.message,
      exitCode: err.status ?? 1,
    };
  });
}

// ------------------------- Main -------------------------

async function main() {
  const args = parseArgs(process.argv);

  if (args._input) {
    // user supplied input file
    const inputPath = path.resolve(args._input);
    console.log(`📂 Reading spec from: ${inputPath}`);

    const spec = readSpec(inputPath);
    console.log("🔍 Normalized spec (first 200 chars):", spec.slice(0, 200));

    // Step 1: LLM codegen
    console.log("▶ Calling LLM codegen …");
    let asm;
    try {
      asm = await codegenAssembly(spec);
    } catch (e) {
      console.error("❌ Codegen failed:", e.message);
      exit(1);
    }

    // Step 2: Guard validation
    console.log("🛡️ Guard validation …");
    const guard = guardAssembly(asm);
    if (!guard.ok) {
      console.error("❌ Guard rejected:", guard.reason);
      exit(1);
    }
    console.log("✅ Guard passed");

    // Step 3: Build binary
    const outPath = args.output || `/tmp/supalang_${Date.now()}`;
    const binFile = `${outPath}.bin`;
    console.log("🛠️ Building binary …");
    const built = buildBinary(asm, binFile);
    if (!built) {
      console.error("❌ Build step failed – see above");
      exit(1);
    }
    console.log(`✅ Binary written to: ${binFile}`);

    // Step 4: Run
    console.log("▶ Running binary (timeout 10s) …");
    const { stdout, stderr, exitCode } = await runBinary(binFile, 10_000);
    if (exitCode !== 0) {
      console.error(`❌ Process exited with code ${exitCode}`);
      if (stderr) console.error("stderr:", stderr);
    } else {
      console.log("� output:");
      console.log(stdout);
    }
  } else {
    console.error("Usage: supalang <input.txt> [--output <prefix>]");
    exit(1);
  }
}

main().catch((e) => {
  console.error("Unhandled error:", e);
  exit(1);
});
