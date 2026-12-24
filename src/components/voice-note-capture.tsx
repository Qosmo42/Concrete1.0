import { Mic, Square, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { useRadio } from "./radio-context";
import { saveVoiceNoteToMickeyNotes, listVoiceNotes, transcribeVoiceNote } from "@/lib/voice-notes.functions";
import { VOICE_NOTE_MAX_BYTES, VOICE_NOTE_MAX_SECONDS } from "@/lib/voice-notes";

export function VoiceNoteCapture() {
  const radio = useRadio();
  const latestRadio = useRef(radio); latestRadio.current = radio;
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "permission" | "recording" | "stopping">("idle");
  const [seconds, setSeconds] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [message, setMessage] = useState("");
  const [recording, setRecording] = useState<File | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const noteId = useRef<string | null>(null);
  const discard = useRef(false);
  const starting = useRef(false);
  const alive = useRef(true);
  const transcribe = useServerFn(transcribeVoiceNote);
  const keep = useServerFn(saveVoiceNoteToMickeyNotes);
  const list = useServerFn(listVoiceNotes);
  const saving = useMutation({ mutationFn: keep, retry: false, onSuccess: () => { void qc.invalidateQueries({ queryKey: ["voice-note-drafts"] }); } });
  const transcription = useMutation({ mutationFn: transcribe, retry: false, onSuccess: result => {
    if (!latestRadio.current.user) return;
    if (!result.ok) { setMessage(result.message); return; }
    setTranscript(result.transcript);
    const id = noteId.current;
    if (id) saving.mutate({ data: { id, transcript: result.transcript } });
  } });
  const notes = useQuery({ queryKey: ["voice-note-drafts", radio.user?.id], queryFn: () => list(), enabled: open && !!radio.user, retry: false });
  const busy = transcription.isPending || saving.isPending || state !== "idle";

  function cleanup() {
    if (timer.current) { clearInterval(timer.current); timer.current = null; }
    stream.current?.getTracks().forEach(track => track.stop()); stream.current = null;
  }
  useEffect(() => { alive.current = true; return () => { alive.current = false; discard.current = true; if (recorder.current?.state === "recording") recorder.current.stop(); cleanup(); }; }, []);
  useEffect(() => {
    if (!radio.user) { discard.current = true; if (recorder.current?.state === "recording") recorder.current.stop(); cleanup(); setOpen(false); setTranscript(""); setRecording(null); noteId.current = null; }
  }, [radio.user?.id]);

  function stop(cancel = false) {
    discard.current = cancel;
    if (recorder.current?.state === "recording") { setState("stopping"); recorder.current.stop(); }
  }
  async function begin() {
    if (starting.current || busy) return;
    setOpen(true);
    if (recording || transcript) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { setMessage("Microphone recording is unavailable in this browser. Type a note instead."); return; }
    starting.current = true; discard.current = false;
    setState("permission"); setMessage(""); saving.reset(); transcription.reset();
    try {
      const audio = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      if (!alive.current || discard.current || !latestRadio.current.user) { audio.getTracks().forEach(t => t.stop()); setState("idle"); return; }
      stream.current = audio;
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(t => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(audio, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 64000 });
      recorder.current = rec; noteId.current = crypto.randomUUID();
      const chunks: Blob[] = []; let bytes = 0; let elapsed = 0;
      rec.ondataavailable = event => { if (event.data.size) { chunks.push(event.data); bytes += event.data.size; if (bytes > VOICE_NOTE_MAX_BYTES && rec.state === "recording") rec.stop(); } };
      rec.onerror = () => { discard.current = true; cleanup(); setState("idle"); setMessage("Recording stopped unexpectedly. Please try again or type your note."); };
      rec.onstop = () => {
        cleanup(); recorder.current = null;
        if (!alive.current) return;
        setState("idle");
        if (discard.current) return;
        const blob = new Blob(chunks, { type: rec.mimeType });
        if (!blob.size || blob.size > VOICE_NOTE_MAX_BYTES) { setMessage("The recording was empty or too large. Please record a shorter note."); return; }
        const extension = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
        const file = new File([blob], `voice-note.${extension}`, { type: blob.type }); setRecording(file);
        const data = new FormData(); data.set("audio", file); transcription.mutate({ data });
      };
      if (latestRadio.current.playing) latestRadio.current.toggle();
      rec.start(1000); setSeconds(0); setState("recording");
      timer.current = setInterval(() => { elapsed++; setSeconds(elapsed); if (elapsed >= VOICE_NOTE_MAX_SECONDS && rec.state === "recording") { setState("stopping"); rec.stop(); } }, 1000);
    } catch {
      cleanup(); setState("idle"); setMessage("Microphone access was denied or unavailable. Allow microphone access, or type a note below.");
    } finally { starting.current = false; }
  }
  function newNote() { setTranscript(""); setRecording(null); noteId.current = null; setMessage(""); saving.reset(); transcription.reset(); }
  if (!radio.user) return null;
  return <>
    <button className="voice-note-shortcut" aria-label="Record a note for MickeyNotes" title="Record a note for MickeyNotes" onClick={() => { if (state !== "idle" || transcription.isPending || saving.isPending) setOpen(true); else void begin(); }}>
      {state === "recording" ? <Square size={22} /> : <Mic size={23} />}<span className="sr-only">Quick voice note</span>
    </button>
    <Dialog open={open} onOpenChange={value => { if (!value && state === "permission") discard.current = true; if (!value && state === "recording") stop(); setOpen(value); }}>
      <DialogContent className="voice-note-dialog">
        <DialogTitle>Quick note for MickeyNotes</DialogTitle>
        <DialogDescription>Speak here without leaving MickeyRadio. Listening pauses while you record; resume it when you’re finished.</DialogDescription>
        <p className="notice-panel">Captured speech is saved as a private MickeyNotes note, not an assistant command. A private copy stays in MickeyRadio so a failed send can be retried.</p>
        {state === "permission" && <p role="status">Waiting for microphone permission…</p>}
        {state === "recording" && <div className="voice-note-recording"><Mic size={28} /><p role="status">Recording · {seconds}s / {VOICE_NOTE_MAX_SECONDS}s</p><button className="button-primary" onClick={() => stop()}><Square size={18} />Stop and keep note</button><button className="button-secondary" onClick={() => { stop(true); setMessage("Recording discarded."); }}>Discard recording</button></div>}
        {(state === "stopping" || transcription.isPending || saving.isPending) && <p role="status"><LoaderCircle size={18} />{saving.isPending ? "Saving your note to MickeyNotes…" : state === "stopping" ? "Finishing recording…" : "Transcribing your note…"}</p>}
        {message && <p role="status">{message}</p>}
        {transcription.isError && <p role="alert">Transcription did not return. Your recording remains here; retrying may incur another charge.</p>}
        {recording && !busy && !transcript && <button className="button-secondary" onClick={() => { const data = new FormData(); data.set("audio", recording); setMessage(""); transcription.mutate({ data }); }}>Retry transcription</button>}
        {state === "idle" && !transcription.isPending && <>
          <label className="voice-note-text">Note text<textarea aria-label="Voice note text" rows={4} maxLength={8000} readOnly={saving.isPending || !!saving.variables} value={transcript} onChange={e => setTranscript(e.target.value)} placeholder="Or type a quick note" /></label>
          <button className="button-primary" disabled={!transcript.trim() || saving.isPending || saving.data?.delivered === true} onClick={() => { noteId.current ??= crypto.randomUUID(); saving.mutate({ data: { id: noteId.current, transcript } }); }}>Save to MickeyNotes</button>
          {saving.data && <p role={saving.data.delivered ? "status" : "alert"}>{saving.data.message}</p>}
          {saving.isError && <p role="alert">{saving.error.message}</p>}
          {saving.variables && <p>Use New note for changes. Retrying keeps this capture’s original text.</p>}
          <button className="button-secondary" disabled={saving.isPending} onClick={() => { if ((transcript || recording) && !saving.data && !window.confirm("Discard this unsaved note?")) return; newNote(); }}>New note</button>
          {!recording && !transcript && <button className="button-secondary" onClick={() => void begin()}>Start recording</button>}
        </>}
        <details><summary>Recent captured notes</summary>
          {notes.isError && <p role="alert">Kept notes could not be loaded.</p>}
          {notes.data?.length === 0 && <p>No kept notes yet.</p>}
          {notes.data?.map(note => <article key={note.id}><small>{new Date(note.created_at).toLocaleString()} · Delivery: {note.delivery_status}</small><p className="mickeynotes-content">{note.transcript}</p>{note.delivery_status !== "sent" && <button className="button-secondary" disabled={busy} onClick={() => { noteId.current = note.id; setTranscript(note.transcript); setRecording(null); setMessage(""); saving.reset(); transcription.reset(); saving.mutate({ data: { id: note.id, transcript: note.transcript } }); }}>{note.delivery_status === "failed" ? "Retry" : "Send or retry this note"}</button>}</article>)}
        </details>
      </DialogContent>
    </Dialog>
  </>;
}