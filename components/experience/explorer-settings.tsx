"use client";
import { Dialog } from "radix-ui";
import { MousePointer2, Settings2, Sparkles, Volume2, X } from "lucide-react";
import { avatars, avatarNames, useExplorer } from "@/hooks/use-explorer";
import { SantaHatAvatar } from "@/components/ui/santa-hat-avatar";
import { Switch } from "@/components/ui/switch";

export function ExplorerSettings({ navbar = false }: { navbar?: boolean }) {
  const p = useExplorer();
  return <Dialog.Root>
    <Dialog.Trigger asChild>{navbar
      ? <button className="avatar-button" aria-label="Explorer settings"><SantaHatAvatar /></button>
      : <button className="button paper-button"><Settings2 size={16} /> Edit passport</button>}
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="overlay" />
      <Dialog.Content className="settings">
        <Dialog.Close className="dialog-close" aria-label="Close settings"><X size={21} /></Dialog.Close>
        <Dialog.Title>Explorer settings</Dialog.Title>
        <Dialog.Description>Personalize your passport and atlas.</Dialog.Description>
        <label className="text-field">Explorer name<input maxLength={36} placeholder="Christmas Explorer" value={p.name} onChange={e => p.update({ name: e.target.value })} /></label>
        <fieldset className="avatar-options"><legend>Choose an avatar</legend>
          {avatars.map((glyph, index) => <label key={glyph} title={avatarNames[index]}><input type="radio" name="avatar" checked={p.avatar === index} onChange={() => p.update({ avatar: index })}/><span aria-hidden="true">{glyph}</span><span className="sr-only">{avatarNames[index]}</span></label>)}
        </fieldset>
        <label className="preference"><span><Sparkles size={17}/> Festive mode</span><Switch checked={p.festive} onCheckedChange={festive => p.update({ festive })}/></label>
        <label className="preference"><span><MousePointer2 size={17}/> Festive cursor</span><Switch checked={p.cursor} onCheckedChange={cursor => p.update({ cursor })}/></label>
        <label className="preference"><span><Volume2 size={17}/> Music and chimes</span><Switch checked={p.playing} onCheckedChange={() => void p.toggleSound()}/></label>
        <label className="volume"><span>Volume <output>{Math.round(p.volume * 100)}%</output></span><input type="range" min={0} max={1} step={.05} value={p.volume} onChange={e => p.update({ volume: e.target.valueAsNumber })}/></label>
        <Dialog.Close className="button red settings-done">Done</Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
