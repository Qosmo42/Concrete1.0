import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Camera, Check, ChevronDown, CircleHelp, FileCheck2, ImagePlus, Leaf, Loader2, MapPin, RotateCcw, ScanLine, Search, ShieldCheck, Sparkles, X } from "lucide-react";
import type { Attributes, Classification, Decision, Municipality } from "../../../shared/bintruth";
import { classify, compareCities, decideCity, getHealth, getMunicipalities, preparePhoto, sourceUrl } from "../lib/bintruth";
import { DEMOS, ITEMS, itemFor } from "../lib/catalog";
import { CompareView } from "../components/CompareView";
import { AboutView } from "../components/AboutView";

type Health = Awaited<ReturnType<typeof getHealth>>;
type Result = { kind: "result"; photoUrl: string; item: string; decision: Decision; attributes: Attributes; probability?: number };
type FlowState =
  | { kind: "scan" } | { kind: "loading"; photoUrl: string; demo?: boolean }
  | { kind: "abstain"; photoUrl: string; classification: Classification }
  | { kind: "question"; photoUrl: string; item: string; decision: Decision; attributes: Attributes; probability?: number }
  | Result | { kind: "error"; photoUrl?: string; message: string };

export default function Home() {
  const [flow, setFlow] = useState<FlowState>({ kind: "scan" });
  const [screen, setScreen] = useState<"flow" | "compare" | "about">("flow");
  const [cities, setCities] = useState<Municipality[]>([]);
  const [health, setHealth] = useState<Health | null>(null);
  const [city, setCity] = useState(() => localStorage.getItem("bin-truth-city") ?? "");
  const [demo, setDemo] = useState(() => new URLSearchParams(window.location.search).get("demo") === "1");
  const [checking, setChecking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [compareItem, setCompareItem] = useState("cardboard");
  const [compareAttributes, setCompareAttributes] = useState<Attributes>({});
  const [compareReturn, setCompareReturn] = useState<Result | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const requestId = useRef(0);
  const activePhotoUrl = useRef("");
  const photoUrl = "photoUrl" in flow ? flow.photoUrl : undefined;

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([getMunicipalities(), getHealth()]).then(([list, status]) => {
      if (controller.signal.aborted) return;
      setCities(list); setHealth(status);
      if (!list.some(entry => entry.slug === city) && list[0]) setCity(list[0].slug);
    }).catch(() => { if (!controller.signal.aborted) setHealth(null); });
    return () => controller.abort();
  }, []);
  useEffect(() => { if (city) localStorage.setItem("bin-truth-city", city); }, [city]);
  useEffect(() => {
    if (activePhotoUrl.current && activePhotoUrl.current !== photoUrl) URL.revokeObjectURL(activePhotoUrl.current);
    activePhotoUrl.current = photoUrl ?? "";
  }, [photoUrl]);
  useEffect(() => () => { if (activePhotoUrl.current) URL.revokeObjectURL(activePhotoUrl.current); }, []);
  useEffect(() => {
    if (!checking) return;
    setProgress(0);
    const timer = window.setInterval(() => setProgress(value => Math.min(2, value + 1)), 1800);
    return () => window.clearInterval(timer);
  }, [checking]);

  async function run(blob: Blob, isDemo = false) {
    const id = ++requestId.current;
    const photoUrl = URL.createObjectURL(blob);
    setScreen("flow"); setFlow({ kind: "loading", photoUrl, demo: isDemo }); setChecking(true);
    try {
      const classification = await classify(await preparePhoto(blob));
      if (id !== requestId.current) return;
      if (classification.abstain) { setFlow({ kind: "abstain", photoUrl, classification }); return; }
      const item = classification.predictions[0].item;
      const attributes = classification.suggested_attributes ?? {};
      const decision = await decideCity(city, item, attributes);
      if (id !== requestId.current) return;
      setFlow(decision.status === "need_info"
        ? { kind: "question", photoUrl, item, decision, attributes, probability: classification.predictions[0].prob }
        : { kind: "result", photoUrl, item, decision, attributes, probability: classification.predictions[0].prob });
    } catch (error) {
      if (id === requestId.current) setFlow({ kind: "error", photoUrl, message: (error as Error).message });
    } finally { if (id === requestId.current) setChecking(false); }
  }
  async function choose(item: string, attributes: Attributes, photoUrl = "", probability?: number) {
    setChecking(true);
    try {
      const decision = await decideCity(city, item, attributes);
      if (decision.status === "need_info") setFlow({ kind: "question", photoUrl, item, decision, attributes, probability });
      else setFlow({ kind: "result", photoUrl, item, decision, attributes, probability });
    } catch (error) { setFlow({ kind: "error", photoUrl, message: (error as Error).message }); }
    finally { setChecking(false); }
  }
  function reset() { requestId.current++; setFlow({ kind: "scan" }); setScreen("flow"); setChecking(false); if (camera.current) camera.current.value = ""; if (upload.current) upload.current.value = ""; }
  function showCompare(item: string, attributes: Attributes) {
    setCompareItem(item); setCompareAttributes(attributes);
    setCompareReturn(flow.kind === "result" ? flow : null);
    setScreen("compare"); window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function selectItem(item: string) {
    if (flow.kind === "abstain") { choose(item, {}, flow.photoUrl); return; }
    if (flow.kind === "result") { choose(item, {}, flow.photoUrl); return; }
  }

  const cityEntry = cities.find(entry => entry.slug === city);
  return (
    <div className="site-shell">
      <header className="topbar">
        <button className="wordmark" onClick={reset} aria-label="Bin-Truth home"><span className="brand-mark" aria-hidden="true"><Leaf size={21} strokeWidth={2.6} /></span><span>BIN<span className="wordmark-slash">/</span>TRUTH</span></button>
        <div className="top-actions">
          {demo && <span className="demo-pill"><Sparkles size={12} /> Demo</span>}
          <button className={screen === "about" ? "icon-button active" : "icon-button"} onClick={() => setScreen(screen === "about" ? "flow" : "about")} aria-label="About and limits"><CircleHelp size={21} /></button>
        </div>
      </header>
      <div className="paper">
        <aside className="margin-rail" aria-hidden="true"><span>YOUR NEIGHBOURHOOD</span><span>RIGHT BIN. REAL RULES.</span><span>01 / LOCAL GUIDE</span></aside>
        <main id="main" className="content">
          {screen === "about" ? <AboutView health={health} demo={demo} onBack={() => setScreen("flow")} /> : screen === "compare" ? (
            <CompareView item={compareItem} setItem={setCompareItem} attributes={compareAttributes} setAttributes={setCompareAttributes} onBack={() => { if (compareReturn) { setFlow(compareReturn); } setScreen("flow"); }} />
          ) : <>
            {health && (!health.rules_verified || health.simulation) && <div className="honesty-strip"><span className="honesty-symbol">i</span><span><strong>{health.simulation ? "Illustrative demo" : "Draft rule book"}.</strong> {health.simulation ? "Object checks are simulated, not an AI model. " : ""}{!health.rules_verified && "Cities below are fictional examples, not official sorting advice. "}<button onClick={() => setScreen("about")}>What this means <ArrowUpRight size={12} /></button></span></div>}
            {flow.kind === "scan" && <ScanView city={city} cities={cities} setCity={setCity} demo={demo} setDemo={setDemo} onCamera={() => camera.current?.click()} onUpload={() => upload.current?.click()} onDemo={(url, id) => { fetch(url).then(response => response.blob()).then(blob => run(blob, true)).catch(() => setFlow({ kind: "error", message: "The example could not load. Try again or use your camera." })); if (id === "ambiguous") { /* The server decides abstention from the real image. */ } }} />}
            {flow.kind === "loading" && <LoadingView photoUrl={photoUrl!} progress={progress} />}
            {flow.kind === "abstain" && <AbstainView photoUrl={flow.photoUrl} onRetake={reset} onChoose={selectItem} />}
            {flow.kind === "question" && <QuestionView flow={flow} checking={checking} onAnswer={(attribute, value) => choose(flow.item, { ...flow.attributes, [attribute]: value }, flow.photoUrl, flow.probability)} onReset={reset} />}
            {flow.kind === "result" && <ResultView flow={flow} city={cityEntry} onReset={reset} onChoose={selectItem} onCompare={() => showCompare(flow.item, flow.attributes)} />}
            {flow.kind === "error" && <ErrorView message={flow.message} onRetry={() => photoUrl ? fetch(photoUrl).then(response => response.blob()).then(blob => run(blob)).catch(() => setFlow({ kind: "error", message: "Please take another photo." })) : reset()} onReset={reset} />}
          </>}
          <footer className="site-footer"><span>Make a small choice. Make a real difference.</span><button onClick={() => setScreen("about")}>Privacy &amp; limits <ArrowUpRight size={13} /></button></footer>
        </main>
      </div>
      <input ref={camera} className="sr-only" type="file" accept="image/*" capture="environment" aria-label="Take a photo of an item" onChange={event => { const file = event.target.files?.[0]; if (file) run(file); }} />
      <input ref={upload} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Upload a photo of an item" onChange={event => { const file = event.target.files?.[0]; if (file) run(file); }} />
    </div>
  );
}

type ScanProps = { city: string; cities: Municipality[]; setCity: (city: string) => void; demo: boolean; setDemo: (value: boolean) => void; onCamera: () => void; onUpload: () => void; onDemo: (url: string, id: string) => void };
function ScanView({ city, cities, setCity, demo, setDemo, onCamera, onUpload, onDemo }: ScanProps) {
  return <div className="screen scan-screen">
    <div className="eyebrow"><span>01</span> YOUR LOCAL GUIDE</div>
    <h1>One object.<br />The <em>right</em> bin.</h1>
    <p className="lede">Sorting rules change from one city to the next. Get an answer for <strong>your</strong> city, not a generic guess.</p>
    <div className="city-picker field-group"><label htmlFor="city"><MapPin size={14} /> Where are you sorting?</label><div className="select-wrap"><select id="city" value={city} onChange={event => setCity(event.target.value)} aria-describedby="city-note">{cities.length ? cities.map(entry => <option key={entry.slug} value={entry.slug}>{entry.name}</option>) : <option value="">Loading cities…</option>}</select><ChevronDown size={17} aria-hidden="true" /></div><span id="city-note">Saved on this device only. No account needed.</span></div>
    <button className="camera-button" onClick={onCamera} disabled={!city}><span className="camera-icon"><Camera size={30} strokeWidth={1.8} /></span><span><strong>Take a photo</strong><small>Check an item before you toss it</small></span><ArrowRight size={24} className="camera-arrow" /></button>
    <div className="upload-row"><button className="text-button" onClick={onUpload}><ImagePlus size={16} /> Upload a photo instead</button><span>JPEG, PNG or WebP · up to 6 MB</span></div>
    <div className="process-row"><div><span className="process-number">1</span><strong>Snap</strong><small>One item at a time</small></div><div><span className="process-number">2</span><strong>Check</strong><small>Only relevant details</small></div><div><span className="process-number">3</span><strong>Sort</strong><small>See the evidence</small></div></div>
    <section className="examples-section">
      <div className="section-heading"><div><span className="eyebrow">TRY IT WITHOUT A CAMERA</span><h2>{demo ? "Pick a sample" : "The demo shelf"}</h2></div><button className={demo ? "small-toggle active" : "small-toggle"} aria-pressed={demo} onClick={() => { const value = !demo; setDemo(value); const url = new URL(window.location.href); value ? url.searchParams.set("demo", "1") : url.searchParams.delete("demo"); window.history.replaceState(null, "", url); }}>{demo ? "On" : "Off"}</button></div>
      <p className="small-copy">Our own illustrations, not real photographs. The blurred sample shows what happens when Bin-Truth is unsure.</p>
      {demo && <div className="example-grid">{DEMOS.map(example => <button key={example.id} className="example-card" onClick={() => onDemo(example.src, example.id)}><img src={example.src} alt={`${example.label}: original illustrative demo photo`} loading="lazy" /><span>{example.label}<ArrowUpRight size={13} /></span></button>)}</div>}
    </section>
    <div className="trust-note"><ShieldCheck size={18} /><p><strong>No photo archive.</strong> Photos are sent for this check, processed in memory and not stored.</p></div>
  </div>;
}
function LoadingView({ photoUrl, progress }: { photoUrl: string; progress: number }) {
  return <div className="screen state-screen" aria-live="polite"><div className="eyebrow"><span>02</span> CHECKING YOUR CITY</div><div className="photo-frame"><img src={photoUrl} alt="The photo you are checking" /></div><h1>Looking for<br /><em>the right rule.</em></h1><div className="progress-track"><span style={{ width: `${[28, 62, 88][progress]}%` }} /></div><p className="state-copy"><Loader2 size={17} className="spin" /> {["Checking your city’s rules…", "Connecting the local detail…", "Finishing the answer…"][progress]}</p><div className="loading-skeleton"><span /><span /><span /></div><p className="small-copy">Usually a few seconds. A connection or image error will be explained here.</p></div>;
}
function AbstainView({ photoUrl, onRetake, onChoose }: { photoUrl: string; onRetake: () => void; onChoose: (item: string) => void }) {
  return <div className="screen state-screen"><div className="eyebrow"><span>02</span> A CALM PAUSE</div><div className="photo-frame small"><img src={photoUrl} alt="The unclear photo" /></div><span className="status-label warning"><CircleHelp size={15} /> Not enough certainty</span><h1>I’m not sure.<br /><em>Let’s check together.</em></h1><p className="lede">This photo doesn’t give a clear answer. Better to pause than send the wrong thing to a bin. Try a clearer photo or tell us what it is.</p><button className="primary-button" onClick={onRetake}><RotateCcw size={18} /> Retake photo</button><p className="choice-label">Or choose the item yourself</p><ItemGrid onChoose={onChoose} /></div>;
}
function QuestionView({ flow, checking, onAnswer, onReset }: { flow: Extract<FlowState, { kind: "question" }>; checking: boolean; onAnswer: (key: string, value: string | boolean) => void; onReset: () => void }) {
  const question = flow.decision.ask[0]; const item = itemFor(flow.item);
  return <div className="screen state-screen"><div className="eyebrow"><span>02</span> ONE DETAIL AT A TIME</div><div className="question-top"><span className="item-token">{item && <item.icon size={22} />}{item?.label ?? flow.item}</span><button className="text-button" onClick={onReset} disabled={checking}><X size={15} /> Start again</button></div><div className="photo-frame mini"><img src={flow.photoUrl} alt="The item being checked" /></div><span className="question-number">One useful question</span><h1>{question.question_en}</h1><p className="lede">We only ask this because it can change your city’s answer.</p><div className="answer-grid">{question.type === "choice" ? question.options?.map(option => <button key={option.value} className="answer-button" onClick={() => onAnswer(question.attribute, option.value)} disabled={checking}>{option.label_en}<ArrowRight size={17} /></button>) : <><button className="answer-button yes" disabled={checking} onClick={() => onAnswer(question.attribute, true)}><Check size={23} /> Yes</button><button className="answer-button" disabled={checking} onClick={() => onAnswer(question.attribute, false)}>No <ArrowRight size={19} /></button></>}</div>{checking && <p className="state-copy" aria-live="polite"><Loader2 size={16} className="spin" /> Checking that detail…</p>}<p className="small-copy">Your photo is not stored. The answer changes the local rule, not the photo.</p></div>;
}
function ResultView({ flow, city, onReset, onChoose, onCompare }: { flow: Result; city?: Municipality; onReset: () => void; onChoose: (item: string) => void; onCompare: () => void }) {
  const [changing, setChanging] = useState(false); const item = itemFor(flow.item);
  const bin = flow.decision.bin;
  return <div className="screen result-screen"><div className="eyebrow"><span>03</span> YOUR LOCAL ANSWER</div>{flow.decision.status === "unknown_rule" ? <div className="unknown-card"><Search size={26} /><h1>No answer for this one.</h1><p>We don’t have a checked rule for this item in {city?.name ?? "this city"} yet. Try the city’s guide or check the item’s packaging.</p></div> : <><div className="result-card" style={{ "--bin": bin?.color } as React.CSSProperties} aria-live="polite" aria-atomic="true"><div className="bin-card-top"><span className="bin-icon"><Leaf size={25} /></span><span className="stream-label">{bin?.stream} collection</span></div><span className="bin-label">Put it in</span><h1>{bin?.label_en}</h1><p className="local-name">{bin?.label_local}</p><div className="instruction"><span>How to sort it</span><strong>{flow.decision.instruction_en}</strong></div></div>{flow.probability !== undefined && <div className="confidence"><div className="confidence-heading"><span>Illustrative top score</span><strong>{Math.round(flow.probability * 100)}%</strong></div><div className="confidence-track"><span style={{ width: `${Math.round(flow.probability * 100)}%` }} /></div><p>Demo prediction, not a calibrated model probability.</p></div>}<div className="city-line"><MapPin size={15} /> Rules for <strong>{city?.name ?? "your city"}</strong>{city && !city.verified && <span className="sample-label">Sample city</span>}</div><CitationView decision={flow.decision} /><div className="result-actions"><button className="compare-button" onClick={onCompare}>See other cities <ArrowRight size={18} /></button><button className="text-button" onClick={() => setChanging(value => !value)}>Wrong item? Change <ChevronDown size={15} /></button></div>{changing && <ItemGrid onChoose={onChoose} />}</>}<div className="fresh-check"><button className="primary-button" onClick={onReset}><Camera size={18} /> Check another item</button></div><p className="small-copy privacy-line"><ShieldCheck size={14} /> Photos are processed in memory and not stored.</p></div>;
}
export function CitationView({ decision }: { decision: Decision }) {
  const citation = decision.citation; if (!citation) return null;
  return <figure className="citation-card"><figcaption><FileCheck2 size={15} /><span>{citation.illustrative ? "Illustrative source" : "Official source"}</span><span className="citation-page">{citation.doc} · p. {citation.page}</span></figcaption><blockquote><p className="quote-translation">{citation.quote_en || citation.quote}</p>{citation.quote_en && citation.quote_en !== citation.quote && <p className="quote-original">{citation.quote}</p>}<p className="quote-caption">{citation.illustrative ? "Illustrative wording · not an official regulation" : "Translation by the team"}</p>{citation.quote_en && citation.quote_en !== citation.quote && <p className="quote-caption">{citation.illustrative ? "Illustrative English wording" : "Official wording"}</p>}</blockquote>{sourceUrl(citation.source_url) && <a href={sourceUrl(citation.source_url)} target="_blank" rel="noreferrer">Open source <ArrowUpRight size={13} /></a>}</figure>;
}
function ItemGrid({ onChoose }: { onChoose: (item: string) => void }) { return <div className="item-grid">{ITEMS.map(item => <button key={item.id} onClick={() => onChoose(item.id)} className="item-button"><item.icon size={24} /><span>{item.label}</span></button>)}</div>; }
function ErrorView({ message, onRetry, onReset }: { message: string; onRetry: () => void; onReset: () => void }) { return <div className="screen state-screen"><div className="eyebrow"><span>!</span> A SMALL DETOUR</div><CircleHelp size={42} className="error-icon" /><h1>We need another look.</h1><p className="lede" role="alert">{message}</p><button className="primary-button" onClick={onRetry}><RotateCcw size={18} /> Try again</button><button className="text-button" onClick={onReset}>Back to scan</button><p className="small-copy">If this keeps happening, choose your item manually from the next photo.</p></div>; }
