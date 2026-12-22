

export function checkEnvironment(env: Record<string, unknown>, level: "normal" | "debug" | "max"): void {

  const execArgs = process.execArgv.join(" ");
  const isDebug = /--inspect|--inspect-brk|--debug|--debug-brk/.test(execArgs);

  const hasDebuggerGlobal = (global as any).__debugger !== undefined;

  if (isDebug || hasDebuggerGlobal) {
    const message = "Anti-tamper: Debugger detected - aborting execution.";
    if (level === "max") {
      throw new Error(message);
    } else if (level === "debug") {
      console.warn(message);
    }

  }

  if (env.__checksum && typeof env.__checksum === "string") {
    const crypto = require("crypto");
    const current = crypto.createHash("sha256").update(JSON.stringify(env)).digest("hex");
    if (current !== env.__checksum) {
      const msg = "Anti-tamper: Environment checksum mismatch.";
      if (level === "max") throw new Error(msg);
      else console.warn(msg);
    }
  }
}

export function getLuaAntiTamper(codeVar: string, hash: number): string {
  if (hash === 0) return "";
  return `
  local _calcHash = 0
  for _hi = 1, #${codeVar} do
    local _op = ${codeVar}[_hi]
    if type(_op) == "number" and _op >= 0 then
      _calcHash = bit32.bxor(_calcHash, _op)
    end
  end
  if _calcHash ~= ${hash} then
    while true do end
  end
`;
}

export function getLuaAntiDebug(): string {
  return `
  local _dg = debug or (type(getfenv) == "function" and getfenv().debug)
  if _dg and type(_dg.getinfo) == "function" then
    local _info = _dg.getinfo(1, "l")
    if not _info then
      while true do end
    end
  end
  if _dg and type(_dg.sethook) == "function" then
    local _s, _e = pcall(function()
      _dg.sethook(function() while true do end end, "l")
      _dg.sethook()
    end)
    if not _s then
      while true do end
    end
  end
`;
}
