import { ArrowLeft, ArrowUpRight, Camera, Check, FileText, Github, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";

type Props = { health: { simulation: boolean; rules_verified: boolean; model_version: string; repository_url: string; feedback_url: string } | null; demo: boolean; onBack: () => void };
export function AboutView({ health, onBack }: Props) {
  const [copied, setCopied] = useState(false);
  async function copyReport() {
    try {
      await navigator.clipboard.writeText("Bin-Truth feedback: the local sorting answer needs review. Please include the item, city, answer and a link to this page (do not attach personal photos).");
      setCopied(true); window.setTimeout(() => setCopied(false), 3000);
    } catch { setCopied(false); }
  }
  const feedback = health?.feedback_url;
  return <div className="screen about-screen">
    <button className="text-button back-button" onClick={onBack}><ArrowLeft size={16} /> Back to the guide</button>
    <div className="eyebrow"><span>04</span> THE SMALL PRINT, IN PLAIN ENGLISH</div>
    <h1>Useful answers.<br /><em>Honest limits.</em></h1>
    <p className="lede">Bin-Truth is a local rules companion. The important part isn’t a clever label; it’s the right instruction, for your city, with a source you can check.</p>
    <section className="about-section"><span className="about-number">01</span><div><h2>What happens to your photo?</h2><p>We send it to our server for this one check. It is held in memory, reduced to a fingerprint for the demo and discarded. Photos are not written to disk, logged or added to a dataset. We do not collect analytics or use advertising cookies.</p><div className="inline-note"><ShieldCheck size={20} /><strong>Photos are processed in memory and not stored.</strong></div></div></section>
    <section className="about-section"><span className="about-number">02</span><div><h2>How the local answer is made</h2><p>A photo check suggests an item type. We read that city’s rule book, ask only the detail that changes its answer, and show the source extract. If confidence is too low, we stop and ask you to retake or choose manually. If no rule exists, we say so.</p><p><strong>This build is an illustrative demo.</strong> The six generated examples use explicit example scores. There is no trained vision model in this build, and the score bar is not a fitted, calibrated probability.</p></div></section>
    <section className="about-section"><span className="about-number">03</span><div><h2>What we don’t know yet</h2><p>The three Example Cities are fictional placeholders. Their sources are illustrative, not official regulations. Replace the YAML files with source-checked municipal rules before calling the answers official. The team must also connect the frozen model, temperature T and threshold τ, and validate the API timings on a phone.</p><p>Only one object should be visible. We don’t detect several items, handle live video, provide collection routes, or guarantee a general web-camera classification. You remain responsible for local rules and packaging instructions.</p></div></section>
    <section className="about-section"><span className="about-number">04</span><div><h2>See the work, help us improve</h2><p>Every sorting answer should be reviewable. If a bin is wrong, report the item, city and answer. Please don’t send personal photos.</p><div className="about-links">{health?.repository_url ? <a href={health.repository_url} target="_blank" rel="noreferrer"><Github size={18} /> Project repository <ArrowUpRight size={15} /></a> : <span className="small-copy">Repository link not configured.</span>}{feedback ? <a href={feedback} target="_blank" rel="noreferrer"><FileText size={18} /> Report a wrong answer <ArrowUpRight size={15} /></a> : <button className="text-button" onClick={copyReport}>{copied ? <Check size={17} /> : <FileText size={17} />} {copied ? "Report copied" : "Copy a feedback note"}</button>}</div>{!feedback && <p className="small-copy">The team feedback link has not been configured yet. Copy this note into the team channel or GitHub issue. No report is sent automatically.</p>}</div></section>
    <div className="about-build"><span>BUILD v1.0</span><span>{health?.model_version ?? "connecting…"}</span>{health?.simulation && <span><Sparkles size={12} /> SIMULATION</span>}</div>
    <div className="fresh-check"><button className="primary-button" onClick={() => { window.location.href = "/?demo=1"; }}><Camera size={18} /> Try a local example</button></div>
    <p className="small-copy">MIT code · CC BY 4.0 data. Atkinson Hyperlegible font under the SIL Open Font License. Original demo illustrations made by the team; no stock imagery.</p>
  </div>;
}
