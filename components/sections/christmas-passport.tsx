"use client";
import Image from "next/image";
import { BookOpen, ChevronLeft, ChevronRight, Download, RotateCcw, Share2, Sparkle } from "lucide-react";
import { AlertDialog } from "radix-ui";
import { useState, type CSSProperties } from "react";
import { countries } from "@/lib/countries";
import { useExplorer } from "@/hooks/use-explorer";
import { ExplorerSettings } from "@/components/experience/explorer-settings";
import { SantaHatAvatar } from "@/components/ui/santa-hat-avatar";

const pageSize = 20;

export function ChristmasPassport() {
  const { name: explorer, visited, update, open } = useExplorer();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [stampedOnly, setStampedOnly] = useState(false);
  const name = explorer.trim() || "Christmas Explorer";
  const total = countries.length;
  const complete = visited.length === total;
  const destinations = stampedOnly ? countries.filter(country => visited.includes(country.slug)) : countries;
  const pageCount = Math.max(1, Math.ceil(destinations.length / pageSize));
  const activePage = Math.min(page, pageCount - 1);
  const visible = destinations.slice(activePage * pageSize, (activePage + 1) * pageSize);

  async function share() {
    const text = `${name} collected ${visited.length} of ${total} Christmas passport stamps in Noël Atlas.`;
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({ title: "My Noël Atlas passport", text, url });
        setStatus("Passport shared.");
      } else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setStatus("Progress copied to your clipboard.");
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setStatus("Sharing is unavailable. Download your passport to share the image.");
    }
  }

  function download() {
    const canvas = document.createElement("canvas");
    const columns = 10;
    const rows = Math.ceil(total / columns);
    const rowHeight = 112;
    const footerY = 360 + rows * rowHeight + 47;
    canvas.width = 1200;
    canvas.height = footerY + 78;
    const ctx = canvas.getContext("2d");
    if (!ctx) { setStatus("Your browser could not create the passport image."); return; }
    ctx.fillStyle = "#f4ead6";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#b79a67";
    ctx.lineWidth = 3;
    ctx.strokeRect(26, 26, canvas.width - 52, canvas.height - 52);
    ctx.lineWidth = 1;
    ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);
    ctx.textAlign = "center";
    ctx.fillStyle = "#963843";
    ctx.font = "600 24px Georgia";
    ctx.fillText("✦  NOËL ATLAS  ✦", 600, 101);
    ctx.fillStyle = "#14283b";
    ctx.font = "56px Georgia";
    ctx.fillText("Christmas Passport", 600, 183);
    ctx.font = "italic 35px Georgia";
    ctx.fillText(name, 600, 239, 1000);
    ctx.font = "20px Arial";
    ctx.fillText(`${visited.length} / ${total} destinations stamped`, 600, 288);
    countries.forEach((country, index) => {
      const x = 105 + (index % columns) * 110;
      const y = 380 + Math.floor(index / columns) * rowHeight;
      const stamped = visited.includes(country.slug);
      ctx.fillStyle = ctx.strokeStyle = stamped ? country.accentColor : "#958778";
      ctx.setLineDash(stamped ? [] : [4, 4]);
      ctx.lineWidth = stamped ? 3 : 1;
      ctx.beginPath();
      ctx.arc(x, y, 29, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = "bold 17px Georgia";
      ctx.fillText(stamped ? country.countryCode : "·", x, y + 6);
      ctx.font = "15px Arial";
      ctx.fillText(country.name, x, y + 51, 102);
    });
    ctx.fillStyle = "#963843";
    ctx.font = "italic 26px Georgia";
    ctx.fillText(complete ? `All ${total} destinations discovered` : "One season. A world of traditions.", 600, footerY);
    canvas.toBlob(blob => {
      if (!blob) { setStatus("Your browser could not create the passport image."); return; }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "noel-atlas-passport.png";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus("Passport image downloaded.");
    }, "image/png");
  }

  return <section id="passport" className="paper passport-section" aria-labelledby="passport-title"><div className="content-width">
    <div className="intro"><p className="eyebrow"><BookOpen size={14}/> Your souvenir</p><h2 id="passport-title">Your Christmas <em>passport.</em></h2><p>Every destination leaves a stamp. See how far you’ve traveled.</p></div>
    <div className="passport-book">
      <div className="passport-cover"><Image src="/branding/mark.svg" width={57} height={57} alt=""/><p className="eyebrow">Noël Atlas</p><hr/><SantaHatAvatar large/><h3>{name}</h3><p>Christmas Passport</p></div>
      <div className="passport-pages">
        <div className="page-header"><div><p className="eyebrow">Passport stamps</p><h3>{complete ? "Journey complete" : "Your destinations"}</h3></div><p><strong>{visited.length}</strong> / {total}</p></div>
        {complete && <p className="celebration" role="status"><Sparkle size={18} fill="currentColor"/> All {total} destinations discovered.</p>}
        <div className="passport-tools">
          <label><input type="checkbox" checked={stampedOnly} onChange={event => { setStampedOnly(event.target.checked); setPage(0); }}/> Stamped only</label>
          {pageCount > 1 && <div className="passport-pagination" aria-label="Passport pages">
            <button type="button" aria-label="Previous passport page" disabled={activePage === 0} onClick={() => setPage(activePage - 1)}><ChevronLeft size={16}/></button>
            <span aria-live="polite">Page {activePage + 1} of {pageCount}</span>
            <button type="button" aria-label="Next passport page" disabled={activePage >= pageCount - 1} onClick={() => setPage(activePage + 1)}><ChevronRight size={16}/></button>
          </div>}
        </div>
        {visible.length ? <div className="stamp-grid">{visible.map(country => {
          const stamped = visited.includes(country.slug);
          return <button className="stamp" data-stamped={stamped} key={country.slug} onClick={() => open(country)}
            aria-label={`${country.name} · ${stamped ? "stamped" : "undiscovered"}`}
            style={{ "--stamp-ink": country.accentColor } as CSSProperties}>
            <i aria-hidden="true"><Sparkle size={16}/>{country.countryCode}</i>{country.name}
          </button>;
        })}</div> : <p className="passport-empty">Your stamps will appear here after you visit a destination.</p>}
      </div>
    </div>
    <div className="passport-actions">
      <ExplorerSettings/><button className="button paper-button" onClick={() => void share()}><Share2 size={16}/> Share progress</button><button className="button red" onClick={download}><Download size={16}/> Download passport</button>
      <AlertDialog.Root><AlertDialog.Trigger asChild><button className="reset" disabled={!visited.length}><RotateCcw size={15}/> Reset stamps</button></AlertDialog.Trigger><AlertDialog.Portal><AlertDialog.Overlay className="overlay"/><AlertDialog.Content className="settings">
        <AlertDialog.Title>Reset your passport?</AlertDialog.Title><AlertDialog.Description>This clears all of your destination stamps from this device.</AlertDialog.Description>
        <div className="confirm"><AlertDialog.Cancel className="button paper-button">Cancel</AlertDialog.Cancel><AlertDialog.Action className="button red" onClick={() => { update({ visited: [] }); setPage(0); setStatus("Passport stamps reset."); }}>Reset stamps</AlertDialog.Action></div>
      </AlertDialog.Content></AlertDialog.Portal></AlertDialog.Root>
    </div><p role="status" className="passport-status">{status}</p>
  </div></section>;
}
