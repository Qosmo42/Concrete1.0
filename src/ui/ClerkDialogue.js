import { assetUrl } from '../engine/AssetUrl.js';

export const clerkSpeaker = `<div class="reg-speaker"><span class="reg-tag">户籍员 · 小覃</span>
        <img class="reg-portrait" src="${assetUrl('/public/textures/ui/registry-clerk.png')}" alt="户籍员小覃"></div>`;

export const clerkDialogueStyles = `
.reg-panel {
  position:absolute;bottom:max(env(safe-area-inset-bottom),5%);left:50%;transform:translateX(-50%);
  width:min(86%,1160px);padding:clamp(18px,2.4vw,28px) clamp(20px,3vw,38px) 22px;
  color:var(--lz-ink,#14181f);background:var(--lz-white,#ffffff);
  border:var(--lz-stroke-lg,2.5px) solid var(--lz-ink,#14181f);border-radius:var(--lz-r-lg,16px);
  box-shadow:7px 7px 0 rgba(20,24,31,.20);
}
.reg-line {margin:0 128px 16px 0;font-size:clamp(18px,1.8vw,24px);line-height:1.5;font-weight:800;letter-spacing:.02em;color:var(--lz-ink,#14181f)}
.reg-line:focus {outline:none}
.reg-speaker {position:absolute;right:22px;top:0;display:flex;align-items:flex-start;transform:translateY(-50%);pointer-events:none}
.reg-tag {
  margin:10px -6px 0 0;padding:5px 16px 6px;background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);border-radius:var(--lz-r-xs,6px);
  font-weight:900;font-size:14.5px;letter-spacing:.05em;white-space:nowrap;transform:skew(-6deg);box-shadow:var(--lz-shadow-lime,3px 3px 0 #ccf73a);
}
.reg-tag::before {content:'';position:absolute;left:-9px;top:4px;width:14px;height:14px;background:var(--lz-jade,#00b894);
  clip-path:polygon(47% 0,60% 28%,94% 10%,76% 45%,100% 60%,65% 64%,63% 100%,43% 76%,14% 94%,24% 61%,0 46%,33% 38%)}
.reg-portrait {width:clamp(78px,8vw,102px);aspect-ratio:1;object-fit:cover;background:var(--lz-jade-bg,#e6faf4);
  border:var(--lz-stroke-lg,2.5px) solid var(--lz-ink,#14181f);border-radius:14px;transform:rotate(2deg);box-shadow:4px 4px 0 var(--lz-ink,#14181f)}

@media(max-width:650px) {
  .reg-panel {width:90%;bottom:max(5%,env(safe-area-inset-bottom));padding:26px 14px 16px}
  .reg-speaker {right:12px;transform:translateY(-72%)}
  .reg-tag {font-size:12px;padding:4px 10px}
  .reg-portrait {width:66px}
  .reg-line {margin:0 0 13px;font-size:17px}
}
@media(max-height:460px) {
  .reg-panel {bottom:9px;padding:12px 16px;width:90%}
  .reg-portrait {width:56px}
  .reg-line {margin:0 110px 8px;font-size:16px}
}`;
