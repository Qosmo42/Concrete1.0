import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Upload, CheckCircle2, LockKeyhole, ShieldCheck, AlertTriangle, XCircle, LoaderCircle, Copy, Check } from "lucide-react";
import { checkoutProduct, validateReceipt } from "@/lib/checkout";

type ReceiptAnalysis = {
  status: "consistent" | "review" | "inconsistent";
  amount: string | null;
  entity: string | null;
  reference: string | null;
  transactionDate: string | null;
  transactionId: string | null;
  issues: string[];
  summary: string;
};

const ATTRIBUTION_KEYS = [
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
  "utm_id", "utm_campaign_id", "utm_adset", "utm_adset_id", "utm_ad",
  "utm_ad_id", "fbclid", "gclid", "ttclid", "msclkid",
] as const;

function getAttributionPayload() {
  let saved: Record<string, string> = {};
  try {
    const raw = window.sessionStorage.getItem("subway_attribution");
    if (raw) saved = JSON.parse(raw) as Record<string, string>;
  } catch {
    // Storage can be unavailable; current URL parameters are still collected.
  }

  const params = new URLSearchParams(window.location.search);
  const attribution: Record<string, string> = { ...saved };
  for (const key of ATTRIBUTION_KEYS) {
    const value = params.get(key);
    if (value) attribution[key] = value.slice(0, 500);
  }

  try {
    window.sessionStorage.setItem("subway_attribution", JSON.stringify(attribution));
  } catch {
    // Continue without persistence if browser storage is unavailable.
  }

  const cookies = Object.fromEntries(
    document.cookie.split(";").map((part) => {
      const separator = part.indexOf("=");
      return separator < 0
        ? [part.trim(), ""]
        : [part.slice(0, separator).trim(), decodeURIComponent(part.slice(separator + 1).trim())];
    }),
  );

  return {
    ...attribution,
    fbp: cookies["_fbp"] || "",
    fbc: cookies["_fbc"] || "",
    event_source_url: window.location.href,
  };
}

export const Route = createFileRoute("/checkout-verificacao-subway")({
  head: () => ({ meta: [
    { title: "Checkout — Verificação Subway Surf" },
    { name: "description", content: "Checkout Subway Surf com envio e verificação do comprovativo." },
    { property: "og:title", content: "Verificação Subway Surf — Checkout" },
    { property: "og:description", content: "Envie o comprovativo para verificação." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex, nofollow" },
  ] }),
  component: Checkout,
});

function Checkout() {
  const [step, setStep] = useState<1 | 2>(1);
  const [customer, setCustomer] = useState({ name: "", email: "", phone: "" });
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<ReceiptAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [referenceCopied, setReferenceCopied] = useState(false);

  async function copyReference() {
    try {
      await navigator.clipboard.writeText("963639653");
      setReferenceCopied(true);
      window.setTimeout(() => setReferenceCopied(false), 1800);
    } catch {
      setError("Não foi possível copiar automaticamente. Selecione e copie a referência.");
    }
  }

  function continueToReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setStep(2);
  }

  async function submitReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError("Selecione um comprovativo para continuar.");
      return;
    }
    const invalid = validateReceipt(file);
    if (invalid) {
      setError(invalid);
      return;
    }

    setError(null);
    setAnalysis(null);
    setAnalyzing(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = typeof reader.result === "string" ? reader.result : "";
          const encoded = result.split(",")[1];
          if (!encoded) reject(new Error("Não foi possível ler a imagem."));
          else resolve(encoded);
        };
        reader.onerror = () => reject(new Error("Não foi possível ler o ficheiro selecionado."));
        reader.readAsDataURL(file);
      });

      const response = await fetch("/api/analyze-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mimeType: file.type,
          base64,
          attribution: getAttributionPayload(),
        }),
      });
      const result = await response.json() as { analysis?: ReceiptAnalysis; error?: string };
      if (!response.ok || !result.analysis) throw new Error(result.error || "Não foi possível analisar o comprovativo.");
      setAnalysis(result.analysis);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ocorreu um erro durante a verificação.");
    } finally {
      setAnalyzing(false);
    }
  }

  return (
    <main className="subway-checkout">
      <div className="checkout-test-banner">VERIFICAÇÃO SUBWAY SURF</div>
      <div className="checkout-wrap">
        <header className="checkout-heading">
          <span className="checkout-kicker">SUBWAY SURF</span>
          <h1>{step === 1 ? "Finalize a sua verificação" : "Quase a terminar"}</h1>
          <p>{step === 1 ? "Preencha os seus dados para continuar." : "Agora, efetue o pagamento e envie o comprovativo."}</p>
        </header>
        <section className="checkout-card" aria-labelledby="checkout-product">
          <div className="checkout-product-row">
            <img src="/images/NewYorkIcon.png" alt="Subway Surf" width={80} height={80} fetchPriority="high" />
            <div><span className="checkout-tag">RESUMO DO PEDIDO</span><h2 id="checkout-product">{checkoutProduct.name}</h2></div>
          </div>
          <div className="checkout-total"><span>Total</span><strong>{String(checkoutProduct.price).replace(/\B(?=(\d{3})+(?!\d))/g, ".")} {checkoutProduct.currency}</strong></div>
        </section>
        <section className="checkout-card" aria-labelledby={step === 1 ? "customer-title" : "receipt-title"}>
          {analysis?.status === "consistent" ? (
            <div className="checkout-success" role="status">
              {analysis.status === "consistent" ? <ShieldCheck size={48} /> : analysis.status === "inconsistent" ? <XCircle size={48} /> : <AlertTriangle size={48} />}
              <h2>{analysis.status === "consistent" ? "Comprovativo consistente" : analysis.status === "inconsistent" ? "Dados incompatíveis" : "Verificação necessária"}</h2>
              <p>{analysis.summary}</p>
              <div className="checkout-ai-details">
                <p><strong>Valor identificado:</strong> {analysis.amount || "Não identificado"}</p>
                <p><strong>Entidade:</strong> {analysis.entity || "Não identificada"}</p>
                <p><strong>Referência:</strong> {analysis.reference || "Não identificada"}</p>
                {analysis.transactionDate && <p><strong>Data:</strong> {analysis.transactionDate}</p>}
                {analysis.transactionId && <p><strong>N.º operação:</strong> {analysis.transactionId}</p>}
                {analysis.issues.length > 0 && <ul>{analysis.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>}
              </div>
              <p className="checkout-private"><LockKeyhole size={14} /> A verificação do documento não representa uma confirmação bancária do pagamento.</p>
              <button className="checkout-button" type="button" onClick={() => { setAnalysis(null); setFile(null); setError(null); }}>ENVIAR OUTRO COMPROVATIVO</button>
            </div>
          ) : step === 1 ? (
            <form onSubmit={continueToReceipt} autoComplete="off">
              <h2 id="customer-title">Os seus dados</h2>
              <div className="checkout-fields">
                <label htmlFor="customer-name">Nome completo
                  <input id="customer-name" type="text" required minLength={2} maxLength={100} placeholder="O seu nome completo" value={customer.name} onChange={(event) => setCustomer((current) => ({ ...current, name: event.target.value }))} />
                </label>
                <label htmlFor="customer-email">Email
                  <input id="customer-email" type="email" required maxLength={254} placeholder="nome@exemplo.com" inputMode="email" value={customer.email} onChange={(event) => setCustomer((current) => ({ ...current, email: event.target.value }))} />
                </label>
                <label htmlFor="customer-phone">Número de telefone
                  <input id="customer-phone" type="tel" required minLength={7} maxLength={20} pattern="[+0-9 ()\\-]{7,20}" title="Introduza um número de telefone com 7 a 20 caracteres." placeholder="+244 900 000 000" inputMode="tel" value={customer.phone} onChange={(event) => setCustomer((current) => ({ ...current, phone: event.target.value }))} />
                </label>
              </div>
              <button className="checkout-button" type="submit" style={{ marginTop: "18px" }}>CONTINUAR</button>
              <p className="checkout-private"><LockKeyhole size={14} /> Os seus dados não são enviados nem guardados.</p>
            </form>
          ) : (
            <form onSubmit={submitReceipt} autoComplete="off">
              <div className="checkout-payment-intro">
                <h2 id="receipt-title">Etapa 2 — Comprovativo</h2>
                <p>Siga os dados abaixo para realizar o pagamento e, no final, anexe o comprovativo.</p>
              </div>
              {analysis && (
                <div className="checkout-rejection" role="alert">
                  <div className="checkout-rejection-heading">
                    {analysis.status === "inconsistent" ? <XCircle size={22} /> : <AlertTriangle size={22} />}
                    <h3>{analysis.status === "inconsistent" ? "Verificação necessária" : "Comprovativo em análise"}</h3>
                  </div>
                  <p>{analysis.summary}</p>
                  <div className="checkout-ai-details">
                    <p><strong>Valor identificado:</strong> {analysis.amount || "Não identificado"}</p>
                    <p><strong>Entidade:</strong> {analysis.entity || "Não identificada"}</p>
                    <p><strong>Referência:</strong> {analysis.reference || "Não identificada"}</p>
                    {analysis.transactionDate && <p><strong>Data:</strong> {analysis.transactionDate}</p>}
                    {analysis.transactionId && <p><strong>N.º operação:</strong> {analysis.transactionId}</p>}
                    {analysis.issues.length > 0 && <ul>{analysis.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>}
                  </div>
                  <p className="checkout-private"><LockKeyhole size={14} /> A verificação do documento não representa uma confirmação bancária do pagamento.</p>
                  <p className="checkout-rejection-hint">Confirme os dados de pagamento abaixo e envie um novo comprovativo.</p>
                </div>
              )}
              <section className="checkout-payment-instructions" aria-labelledby="payment-how-title">
                <div className="checkout-payment-heading">
                  <div>
                    <h3 id="payment-how-title">Como pagar?</h3>
                    <p>Pagamento por referência</p>
                  </div>
                </div>
                <div className="checkout-payment-method">
                  <h4>1. Multicaixa Express</h4>
                  <div className="checkout-payment-values">
                    <div className="checkout-payment-value">
                      <span className="checkout-payment-label">Entidade</span>
                      <strong className="checkout-payment-number">00525</strong>
                    </div>
                    <div className="checkout-payment-value checkout-payment-reference">
                      <span className="checkout-payment-label">Referência</span>
                      <div className="checkout-reference-row">
                        <strong className="checkout-payment-number">963639653</strong>
                        <button className="checkout-copy-button" type="button" onClick={copyReference} aria-label="Copiar referência" title="Copiar referência">
                          {referenceCopied ? <Check size={16} /> : <Copy size={16} />}
                        </button>
                      </div>
                    </div>
                    <div className="checkout-payment-value checkout-payment-amount">
                      <span className="checkout-payment-label">Valor a pagar</span>
                      <strong className="checkout-payment-number">{String(checkoutProduct.price).replace(/\B(?=(\d{3})+(?!\d))/g, ".")} {checkoutProduct.currency}</strong>
                    </div>
                  </div>
                </div>
                <h4 className="checkout-payment-steps-title">Passo a passo</h4>
                <ol className="checkout-payment-steps">
                  <li>Abra o Multicaixa Express ou a aplicação do seu banco e entre com o seu PIN.</li>
                  <li>Toque em <strong>Pagamentos</strong>.</li>
                  <li>Escolha <strong>Pagamentos por Referência</strong>.</li>
                  <li>Introduza a <strong>Entidade</strong>, a <strong>Referência</strong> e confirme o <strong>Valor a pagar</strong> indicado acima.</li>
                  <li>Guarde o comprovativo para anexar no campo abaixo.</li>
                </ol>
              </section>
              <section className="checkout-upload-panel" aria-labelledby="upload-title">
                <h3 id="upload-title">2. Envie o comprovativo</h3>
                <p>O comprovativo será verificado com os dados de pagamento indicados acima.</p>
                <label className="checkout-upload" htmlFor="receipt">
                  <Upload size={28} />
                  <strong>{file ? file.name : "Selecionar comprovativo"}</strong>
                  <span>Imagem JPG ou PNG · Até 5 MB</span>
                </label>
                <input id="receipt" className="checkout-file" type="file" accept="image/jpeg,image/png" disabled={analyzing} onChange={(event) => {
                  const next = event.target.files?.[0] ?? null;
                  setFile(next);
                  setAnalysis(null);
                  setError(next ? validateReceipt(next) : null);
                }} />
              </section>
              {error && <p className="checkout-error" role="alert">{error}</p>}
              {analyzing && <p className="checkout-ai-loading" role="status"><LoaderCircle size={18} /> A verificar o comprovativo. Aguarde...</p>}
              <button className="checkout-button" type="submit" disabled={analyzing || !file} style={{ marginTop: "18px" }}>{analyzing ? "A VERIFICAR..." : "ENVIAR COMPROVATIVO"}</button>
              <p className="checkout-private"><LockKeyhole size={14} /> A imagem é enviada de forma segura para análise e não é guardada por esta aplicação.</p>
            </form>
          )}
        </section>
        <footer className="checkout-footer">Subway Surf</footer>
      </div>
    </main>
  );
}
