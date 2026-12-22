// A deterministic landscape keeps the offline edition independent of image hosts.
function noise(n: number) {
  const x = Math.sin(n * 131.37) * 10073.31;
  return x - Math.floor(x);
}

function ridge(offset: number, amplitude: number, seed: number) {
  const path = ["M0 180"];
  for (let i = 0; i <= 180; i++) {
    const t = i / 180;
    const y = offset - amplitude * (Math.sin(t * 16 + seed) + noise(i + seed) * .44 + Math.cos(t * 41) * .28);
    path.push(`L${i * 4} ${y.toFixed(1)}`);
  }
  return path.join("") + "V180Z";
}

export function Sky() {
  return <svg viewBox="0 0 720 180" className="sky" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
    <defs>
      <radialGradient id="dusk" cx=".71" cy=".78" r=".67">
        <stop stopColor="#d9acff"/><stop offset=".24" stopColor="#8c62cb"/>
        <stop offset=".49" stopColor="#503992"/><stop offset=".77" stopColor="#282452"/><stop offset="1" stopColor="#191a2d"/>
      </radialGradient>
      <linearGradient id="trail" x1="0" y1=".8" x2=".95" y2="0">
        <stop stopColor="white"/><stop offset=".33" stopColor="#cbb2ff"/><stop offset="1" stopColor="#b9a0ff" stopOpacity="0"/>
      </linearGradient>
      <radialGradient id="halo">
        <stop stopColor="#fff"/><stop offset=".25" stopColor="#f9d6ff" stopOpacity=".76"/><stop offset="1" stopColor="#bc98ff" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id="shard" x1="0" y1="1" x2=".8" y2="0">
        <stop stopColor="#8a5ac5"/><stop offset="1" stopColor="#242351"/>
      </linearGradient>
      <filter id="mist"><feTurbulence type="fractalNoise" baseFrequency=".023 .097" numOctaves="4" seed="4"/></filter>
      <g id="star"><path d="M0 -8L1.1 -1L7 0 1 1 0 9 -1 1 -7 0 -1 -1Z" fill="#fff5ff"/></g>
      <g id="rock">
        <path fill="url(#shard)" d="M0 0L12 -43 34 -61 29 -12 21 14Z"/>
        <path fill="#191a3c" d="M0 0L12 -43 23 -45 21 14Z"/>
        <path fill="#be97fa" d="M12 -43L34 -61 23 -45Z"/>
        <path fill="#3a2e67" d="M17 -27L23 -45 21 14 12 -4Z"/>
      </g>
    </defs>
    <rect width="720" height="180" fill="url(#dusk)"/>
    <path d="M0 140L720 -35V105L0 170Z" opacity=".26" filter="url(#mist)" style={{ mixBlendMode: "screen" }} />
    {Array.from({ length: 170 }, (_, i) =>
      <circle key={i} cx={noise(i) * 720} cy={noise(i + 300) * 145} r={noise(i + 43) * .95} fill="white" opacity={.3 + noise(i) * .7} />)}
    <g transform="translate(494,97)" fill="none" stroke="#ead4ff">
      <circle r="73" opacity=".28" strokeDasharray="1 3"/><circle r="67" opacity=".3" strokeWidth=".6"/>
      <circle r="57" opacity=".4" strokeWidth=".7"/><circle r="54" opacity=".3" strokeDasharray="45 9"/>
      <path d="M0 -87V76M-119 0H119M-65 -64L65 64M-64 64L64 -64" opacity=".23" strokeWidth=".65"/>
      <path d="M0 -78L6 -67 0 -56 -6 -67ZM-76 0L-67 -4 -58 0 -67 4ZM76 0L67 -4 58 0 67 4Z" strokeWidth=".9"/>
      <circle r="38" fill="#e1bbff" opacity=".4" stroke="none"/>
    </g>
    {[[350, 64, .8], [591, 48, .52], [380, 91, .44], [316, 104, .45], [605, 91, .88], [290, 66, .29]].map(([x, y, s], i) =>
      <g key={i} transform={`translate(${x},${y}) scale(${s})`}>
        <path fill="url(#trail)" d="M0 0L161 -97 38 -20Z"/><circle r="2" fill="white"/><circle r="13" fill="url(#halo)" />
      </g>)}
    <circle cx="494" cy="97" r="72" fill="url(#halo)"/>
    <g transform="translate(494,97)">
      <path fill="url(#trail)" d="M-2 2L191 -133 57 -29Z"/>
      <path fill="url(#trail)" d="M-3 8L185 -106 64 -28Z" opacity=".62"/>
      <path d="M0 0L151 -98M-30 14L61 -47M27 -6L187 -106" stroke="#fff4ff" strokeWidth="1" opacity=".66"/>
      <use href="#star" transform="scale(3.9)"/><circle r="8" fill="white"/>
    </g>
    <use href="#star" x="494" y="29"/><use href="#star" x="669" y="47"/>
    <use href="#rock" transform="translate(387 77) scale(.24)"/>
    <use href="#rock" transform="translate(617 62) scale(.32)"/>
    <use href="#rock" transform="translate(580 114) scale(.56)"/>
    <path d={ridge(137, 13, 16)} fill="#514388" opacity=".74"/>
    <path d={ridge(155, 20, 21)} fill="#373063"/>
    <path d="M201 180L311 114 325 123 350 103 378 139 403 133 435 162 490 175 570 146 598 142 641 111 720 96V180Z" fill="#252347"/>
    <use href="#rock" transform="translate(327 162) scale(.8 1.4)"/>
    <use href="#rock" transform="translate(628 155) scale(.88 1.15)"/>
    <use href="#rock" transform="translate(644 152) scale(1.22 1.9)"/>
    <use href="#rock" transform="translate(693 142) scale(.6 1.53)"/>
    <path d="M214 180L310 140 342 127 370 155 403 159 421 171 468 180 539 170 574 156 600 159 669 114 720 90V180Z" fill="#18192e"/>
    <path d="M361 180L332 139 369 156 378 156 382 165 429 180M614 180L659 133 693 118 720 124V180Z" fill="#121322"/>
  </svg>;
}
