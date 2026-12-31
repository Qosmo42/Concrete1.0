import QRCode from "qrcode";
import "./styles.css";
import {
  bytesToHex,
  privateKeyToPublicKey,
  privateKeyToWif,
  publicKeyToP2pkh,
  publicKeyToP2wpkh,
  randomPrivateKey,
} from "./wallet.js";

const app = document.querySelector("#app");

let wallet = null;
let privateKeyRevealed = false;

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function render() {
  app.innerHTML = `
    <header class="topbar">
      <a class="brand" href="#" aria-label="Bitcoin Efficient paper wallet">
        <span class="brand-mark"><img src="/bitcoin-efficient-logo.png" alt="" /></span>
        <span>
          <strong>Bitcoin Efficient</strong>
          <small>Paper wallet generator</small>
        </span>
      </a>
      <span class="network-badge"><i></i> BTCE mainnet</span>
    </header>

    <main>
      <section class="intro">
        <div>
          <p class="eyebrow">Offline-ready key generation</p>
          <h1>Secure a new BTCE address.</h1>
          <p class="intro-copy">Generate a wallet locally in this browser. Your keys are never sent to a server or saved by this app.</p>
        </div>
        <button id="generateButton" class="generate-button" type="button">
          <span>${wallet ? "Generate new wallet" : "Generate wallet"}</span>
          <span aria-hidden="true">→</span>
        </button>
      </section>

      ${wallet ? renderWallet() : renderEmptyState()}
    </main>

    <footer>
      <p>Use on a trusted, offline device. Anyone with the private key controls the funds.</p>
    </footer>
  `;

  document.querySelector("#generateButton").addEventListener("click", generateWallet);
  document.querySelector("#clearButton")?.addEventListener("click", clearWallet);
  document.querySelector("#revealButton")?.addEventListener("click", revealPrivateKey);
  document.querySelector("#printButton")?.addEventListener("click", () => window.print());
  document.querySelectorAll("[data-copy]").forEach((button) => {
    button.addEventListener("click", () => copyText(button.dataset.copy));
  });
}

function renderEmptyState() {
  return `
    <section class="empty-card">
      <div class="empty-orbit">
        <span class="orbit-ring ring-one"></span>
        <span class="orbit-ring ring-two"></span>
        <div class="empty-mark"><img src="/bitcoin-efficient-logo.png" alt="Bitcoin Efficient logo" /></div>
      </div>
      <div>
        <h2>Your wallet is ready to be created</h2>
        <p>The app uses your browser's secure random number generator and creates keys only in memory.</p>
      </div>
    </section>
  `;
}

function renderWallet() {
  const publicKeyHex = bytesToHex(wallet.publicKey);
  const address = wallet.p2pkh;
  const segwitAddress = wallet.p2wpkh;

  return `
    <section class="wallet-card" aria-live="polite">
      <div class="wallet-toolbar">
        <div>
          <p class="eyebrow">Generated wallet</p>
          <p class="wallet-date">${new Date().toLocaleString()}</p>
        </div>
        <div class="toolbar-actions">
          <button id="clearButton" class="text-button" type="button">Clear</button>
          <button id="printButton" class="print-button" type="button">Print wallet</button>
        </div>
      </div>

      <div class="wallet-grid">
        <article class="wallet-side public-side">
          <div class="side-heading">
            <span class="step">1</span>
            <div>
              <p>Public</p>
              <h2>Deposit address</h2>
            </div>
          </div>
          <div class="qr-frame">
            <img id="addressQr" alt="QR code for Bitcoin Efficient deposit address" />
          </div>
          <div class="address-block">
            <label>P2PKH address</label>
            <div class="value-row">
              <code>${escapeHtml(address)}</code>
              <button class="copy-button" type="button" data-copy="${escapeHtml(address)}" aria-label="Copy P2PKH address">Copy</button>
            </div>
          </div>
          <div class="address-block compact">
            <label>Native SegWit address</label>
            <code>${escapeHtml(segwitAddress)}</code>
          </div>
          <p class="side-note">Share this side to receive BTCE.</p>
        </article>

        <article class="wallet-side private-side">
          <div class="side-heading">
            <span class="step">2</span>
            <div>
              <p>Private</p>
              <h2>Keep secret</h2>
            </div>
          </div>

          ${privateKeyRevealed ? `
            <div class="qr-frame private-qr-frame">
              <img id="privateQr" alt="QR code for private key" />
            </div>
            <div class="address-block">
              <label>Wallet Import Format (WIF)</label>
              <div class="value-row">
                <code class="private-value">${escapeHtml(wallet.wif)}</code>
                <button class="copy-button private-copy" type="button" data-copy="${escapeHtml(wallet.wif)}" aria-label="Copy private key">Copy</button>
              </div>
            </div>
            <div class="address-block compact">
              <label>Compressed public key</label>
              <code>${escapeHtml(publicKeyHex)}</code>
            </div>
            <p class="danger-note">Anyone who reads this key can spend your BTCE.</p>
          ` : `
            <div class="locked-panel">
              <div class="lock-icon" aria-hidden="true">
                <span></span>
              </div>
              <h3>Private key hidden</h3>
              <p>Reveal it only when you are ready to print or write it down securely.</p>
              <button id="revealButton" class="reveal-button" type="button">Reveal private key</button>
            </div>
          `}
        </article>
      </div>

      <section class="usage-panel">
        <div class="usage-heading">
          <p class="eyebrow">How to use</p>
          <h2>Deposit, save, and import</h2>
        </div>
        <ol class="usage-steps">
          <li>
            <span>01</span>
            <div>
              <h3>Deposit</h3>
              <p>Send BTCE only to the P2PKH address or the native SegWit address shown above.</p>
            </div>
          </li>
          <li>
            <span>02</span>
            <div>
              <h3>Save securely</h3>
              <p>Print both sides or record the WIF offline. Never share or photograph the private side.</p>
            </div>
          </li>
          <li>
            <span>03</span>
            <div>
              <h3>Import</h3>
              <p>In a Bitcoin Efficient wallet, import the WIF and rescan. Confirm the address before spending.</p>
              <code>bitcoin-efficient-cli -rpcwallet=&lt;wallet&gt; importprivkey "&lt;WIF&gt;" "paper-wallet" true</code>
            </div>
          </li>
        </ol>
      </section>

      <div class="wallet-footer">
        <p>Bitcoin Efficient <strong>BTCE</strong></p>
        <span>Generated locally · never stored</span>
      </div>
    </section>
  `;
}

async function generateWallet() {
  const privateKey = randomPrivateKey();
  const publicKey = privateKeyToPublicKey(privateKey);
  wallet = {
    privateKey,
    publicKey,
    wif: privateKeyToWif(privateKey),
    p2pkh: publicKeyToP2pkh(publicKey),
    p2wpkh: publicKeyToP2wpkh(publicKey),
  };
  privateKeyRevealed = false;
  render();
  await renderQRCodes();
}

async function revealPrivateKey() {
  privateKeyRevealed = true;
  render();
  await renderQRCodes();
}

function clearWallet() {
  wallet = null;
  privateKeyRevealed = false;
  render();
}

async function renderQRCodes() {
  if (!wallet) return;
  await Promise.all([
    QRCode.toDataURL(wallet.p2pkh, {
      width: 320,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#07111f", light: "#ffffff" },
    }).then((url) => {
      document.querySelector("#addressQr").src = url;
    }),
    privateKeyRevealed
      ? QRCode.toDataURL(wallet.wif, {
          width: 320,
          margin: 1,
          errorCorrectionLevel: "M",
          color: { dark: "#07111f", light: "#ffffff" },
        }).then((url) => {
          document.querySelector("#privateQr").src = url;
        })
      : Promise.resolve(),
  ]);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.append(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
}

render();
