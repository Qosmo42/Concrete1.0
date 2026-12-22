import vm from 'node:vm';

const BLOCKED_PATTERNS = [
  /\bprocess\b/,
  /\brequire\s*\(/,
  /\bimport\s*\(/,
  /\bglobalThis\b/,
  /\bFunction\s*\(/,
  /\beval\s*\(/,
  /\bchild_process\b/,
  /\bconstructor\b/,
  /__proto__/,
];

/**
 * Safe, zero-I/O JavaScript computation sandbox (node:vm) so the agent can execute
 * arbitrary deterministic financial math, 4-bucket portfolio splits, INR net-yield
 * matrices, or date-window pairing calculations with zero mental arithmetic errors.
 */
export function runMathScript(code, inputData = {}) {
  const src = String(code || '').trim();
  if (!src) {
    return { ok: false, error: 'Empty script provided.' };
  }
  if (src.length > 8000) {
    return { ok: false, error: 'Script exceeds 8,000 character safety limit.' };
  }
  for (const pat of BLOCKED_PATTERNS) {
    if (pat.test(src)) {
      return { ok: false, error: `Blocked unsafe expression matching ${pat}. Only pure calculations are allowed.` };
    }
  }

  const logs = [];
  const safeConsole = {
    log: (...args) => {
      if (logs.length < 200) {
        logs.push(
          args
            .map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a)))
            .join(' ')
            .slice(0, 1000)
        );
      }
    },
  };

  // Clone inputData cleanly into sandbox realm
  const safeInput = JSON.parse(JSON.stringify(inputData ?? {}));
  const sandbox = vm.createContext(
    {
      input: safeInput,
      console: safeConsole,
      Math,
      JSON,
      Date,
      Number,
      String,
      Boolean,
      Array,
      Object,
      Map,
      Set,
      parseInt,
      parseFloat,
      isNaN,
      isFinite,
    },
    {
      codeGeneration: { strings: false, wasm: false },
    }
  );

  try {
    const wrapped = `(function() {\n${src}\n})()`;
    const result = vm.runInContext(wrapped, sandbox, {
      timeout: 1500,
      filename: 'points_math_sandbox.js',
    });
    return {
      ok: true,
      result: result === undefined ? null : JSON.parse(JSON.stringify(result)),
      logs,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      logs,
    };
  }
}
