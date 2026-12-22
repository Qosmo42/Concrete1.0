import { useEffect, useMemo, useState } from "react";
import { ensureSdk, createRoleIdentity, verifyPayAddress, createPasskeyIdentity } from "./identity.js";
import { splitAtomic, parseUnits, formatUnits } from "./split.js";
import { settleAtomicSplit, orderCommitment } from "./settle.js";

const short = (s, n = 18) => (s && s.length > n ? `${s.slice(0, n)}…` : s);

function encodeCheckout(cfg) {
  const bytes = new TextEncoder().encode(JSON.stringify(cfg));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function decodeCheckout(s) {
  try {
    const b64 = s.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch { return null; }
}
const randHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");

export default function App() {
  const [sdkState, setSdkState] = useState("loading");
  const [roles, setRoles] = useState(null);
  const [item, setItem] = useState("Indie Game License — Deluxe Edition");
  const [price, setPrice] = useState("49.99");
  const [affiliatePct, setAffiliatePct] = useState(10);
  const [reservePct, setReservePct] = useState(5);
  const [link, setLink] = useState("");
  const [checkout, setCheckout] = useState(null);
  const [payState, setPayState] = useState("idle"); // idle|proving|done|error
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [passkeyMsg, setPasskeyMsg] = useState("");
  const [view, setView] = useState("buyer");

  useEffect(() => {
    ensureSdk()
      .then(() => setSdkState("ready"))
      .catch(() => setSdkState("identity-only"));
    setRoles({
      merchant: createRoleIdentity(),
      affiliate: createRoleIdentity(),
      reserve: createRoleIdentity(),
      buyer: createRoleIdentity(),
    });
    const loadHash = () => {
      const fromHash = new URLSearchParams(location.hash.slice(1)).get("c");
      if (fromHash) { const cfg = decodeCheckout(fromHash); if (cfg) setCheckout(cfg); }
    };
    loadHash();
    window.addEventListener("hashchange", loadHash);
    return () => window.removeEventListener("hashchange", loadHash);
  }, []);

  const bps = useMemo(() => {
    const affiliateBps = Math.round(affiliatePct * 100);
    const reserveBps = Math.round(reservePct * 100);
    return { merchantBps: 10000 - affiliateBps - reserveBps, affiliateBps, reserveBps };
  }, [affiliatePct, reservePct]);

  const preview = useMemo(() => {
    try {
      const total = parseUnits(price || "0");
      return { total, shares: splitAtomic(total, bps), error: "" };
    } catch (e) { return { total: null, shares: null, error: e.message }; }
  }, [price, bps]);

  async function makeLink() {
    if (!roles || !preview.shares) return;
    try {
    const orderId = "ord_" + randHex(8);
    const salt = randHex(16);
    const receivers = { merchant: roles.merchant.payAddress, affiliate: roles.affiliate.payAddress, reserve: roles.reserve.payAddress };
    const commitment = await orderCommitment({ orderId, totalBaseUnits: preview.total, bps, receivers, salt });
    const cfg = {
      item, price, bps, orderId, salt, commitment,
receivers,
    };
    const url = `${location.origin}${location.pathname}#c=${encodeCheckout(cfg)}`;
    setLink(url);
    setCheckout(cfg);
    setResult(null); setPayState("idle"); setError("");
    } catch (e) { setError(e.message); }
  }

  async function pay() {
    if (!checkout) return;
    setPayState("proving"); setError("");
    try {
      const total = parseUnits(checkout.price);
      const res = await settleAtomicSplit({
        orderId: checkout.orderId, totalBaseUnits: total, bps: checkout.bps,
        receivers: checkout.receivers, salt: checkout.salt,
      });
      await new Promise((r) => setTimeout(r, 900));
      setResult(res); setPayState("done");
    } catch (e) {
      setError(e.message); setPayState("error");
    }
  }

  async function tryPasskey() {
    setPasskeyMsg("");
    try { await createPasskeyIdentity(); }
    catch (e) { setPasskeyMsg(e.message); }
  }

  return (
    <main>
      <header>
        <h1>QuietCart</h1>
        <p className="tag">Private checkout links with atomic revenue splits, powered by AnomaPay.</p>
        <div className="badges">
          <span className="badge real">Identity layer: REAL AnomaPay SDK v2.0.1 {sdkState === "ready" ? "(WASM ready)" : ""}</span>
          <span className="badge sim">Settlement: SIMULATION MODE — backend credentials pending</span>
        </div>
      </header>

      <section>
        <h2>1 · Seller identities (real Pay Addresses)</h2>
        <p className="hint">Generated in your browser by the AnomaPay SDK keyring. Each party shares only a Pay Address — never a wallet.</p>
        {roles && ["merchant", "affiliate", "reserve"].map((r) => (
          <div className="row" key={r}>
            <span className="role">{r}</span>
            <code title={roles[r].payAddress}>{short(roles[r].payAddress, 42)}</code>
            <span className="ok">{verifyPayAddress(roles[r].payAddress) ? "✓ valid" : "✗ invalid"}</span>
          </div>
        ))}
      </section>

      <section>
        <h2>2 · Create a checkout link</h2>
        <label>Item<input value={item} onChange={(e) => setItem(e.target.value)} /></label>
        <label>Price (USDC)<input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" /></label>
        <label>Affiliate share {affiliatePct}%
          <input type="range" min="0" max={99 - reservePct} value={affiliatePct} onChange={(e) => setAffiliatePct(+e.target.value)} /></label>
        <label>Reserve share {reservePct}%
          <input type="range" min="0" max={99 - affiliatePct} value={reservePct} onChange={(e) => setReservePct(+e.target.value)} /></label>
        {preview.shares && (
          <p className="hint">
            Atomic split of {formatUnits(preview.total)} USDC → merchant {formatUnits(preview.shares.merchant)} ·
            affiliate {formatUnits(preview.shares.affiliate)} · reserve {formatUnits(preview.shares.reserve)}.
            One shielded multi-receiver transfer, exact to the base unit.
          </p>
        )}
        {preview.error && <p className="err">{preview.error}</p>}
        <button onClick={makeLink} disabled={!preview.shares}>Generate checkout link</button>
        {link && <p className="link"><a href={link}><code>{short(link, 90)}</code></a> <button className="ghost" onClick={() => navigator.clipboard?.writeText(link)}>Copy link</button></p>}
      </section>

      <section>
        <h2>3 · Buyer checkout</h2>
        {checkout ? (
          <>
            <p><strong>{checkout.item}</strong> — {checkout.price} USDC</p>
            <p className="hint">Order commitment <code>{short(checkout.commitment, 24)}</code> · the merchant verifies this hash, not a screenshot.</p>
            <div className="btnrow">
              <button onClick={pay} disabled={payState === "proving"}>
                {payState === "proving" ? "Proving shielded transfer…" : "Pay privately"}
              </button>
              <button className="ghost" onClick={tryPasskey}>Use passkey identity</button>
            </div>
            {passkeyMsg && <p className="hint">{passkeyMsg}</p>}
            {error && <p className="err">{error}</p>}
            {result && (
              <div className="receipt">
                <p>✓ Settled atomically <span className="badge sim">simulated</span></p>
                <ol className="hint">{result.steps.map((s) => <li key={s}>{s}</li>)}</ol>
                <div className="btnrow">
                  {["buyer", "merchant", "affiliate", "reserve", "outsider"].map((v) => (
                    <button key={v} className={view === v ? "" : "ghost"} onClick={() => setView(v)}>{v} view</button>
                  ))}
                </div>
                {view === "outsider"
                  ? <p className="hint">On-chain, an outsider sees shielded contract activity and timing — no payees, split ratios, store GMV, or buyer balance. This demo link's metadata is plaintext off-chain; production would encrypt it.</p>
                  : view === "buyer"
                    ? <p className="hint">You paid {checkout.price} USDC. Your source wallet and balance stay private.</p>
                    : (() => {
                        const r = result.receipts.find((x) => x.role === view);
                        return <p className="hint">Credited {formatUnits(r.amount)} USDC to {short(r.payAddress, 24)}. Other parties' shares are hidden on-chain. Note: this demo checkout link itself carries the split ratios and Pay Addresses in plaintext — production links would encrypt that metadata.</p>;
                      })()}
                <button className="ghost" onClick={pay} disabled={payState === "proving"}>Try paying again (replay)</button>
              </div>
            )}
          </>
        ) : <p className="hint">Generate a checkout link above, or open one shared with you.</p>}
      </section>

      <section>
        <h2>Spy View — what a public observer sees</h2>
        <table>
          <thead><tr><th></th><th>Normal ERC-20 checkout</th><th>QuietCart (AnomaPay)</th></tr></thead>
          <tbody>
            <tr><td>Buyer wallet &amp; balance</td><td>Public</td><td>Hidden on-chain</td></tr>
            <tr><td>Store GMV / order volume</td><td>Public, aggregable</td><td>Hidden on-chain</td></tr>
            <tr><td>Affiliate commission %</td><td>Public</td><td>Hidden on-chain</td></tr>
            <tr><td>Who got paid</td><td>Every address</td><td>Shielded Pay Addresses</td></tr>
            <tr><td>Split atomicity</td><td>3 separate transfers</td><td>1 atomic multi-receiver transfer</td></tr>
          </tbody>
        </table>
        <p className="hint">Honest limits: mint/burn boundary amounts and timing are visible at the edges; live settlement needs Heliax backend credentials, so this build simulates that one step and labels it everywhere.</p>
      </section>

      <footer>QuietCart · BNB Chain Privacy Hackathon — AnomaPay track · Built with AI assistance, verified locally.</footer>
    </main>
  );
}
