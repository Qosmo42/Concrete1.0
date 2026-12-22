'use strict';
const ClubArt=(()=>{
const shapes={
 eye:'<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3.3"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9.42 9a2.6 2.6 0 1 1 4.05 2.15C12 12.1 12 12.2 12 13.45M12 16.6h.01"/>',
 volume:'<path d="M3 9h4l5-4v14l-5-4H3Zm13-1q4 4 0 8m3-11q7 7 0 14"/>',
 mute:'<path d="M3 9h4l5-4v14l-5-4H3Zm13 0 6 6m-6 0 6-6"/>',
 pause:'<path stroke-width="3.8" d="M8 5v14M16 5v14"/>',
 map:'<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-3v15m6-12v15"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',chat:'<path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-5 3v-3a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M8 11h.01m4 0h.01m4 0h.01" stroke-width="2.8"/>',
 wifi:'<path d="M2 8q10-9 20 0M5 12q7-6 14 0m-11 4q4-3 8 0M12 20h.01" stroke-width="2.3"/>',
 pen:'<path d="m4 15 12-12 5 5-12 12H4zm9-9 5 5M14 20h7"/>',
 book:'<path d="M2 5q5-2 10 1 5-3 10-1v14q-5-2-10 1-5-3-10-1zm10 1v14"/>',
 undo:'<path d="M4 10h10a6 6 0 0 1 0 12M9 5l-5 5 5 5" transform="translate(0 -2)"/>',
 hand:'<path d="m3 9 4-4 3 1 4-.7L21 10l-4 7-3 2-6-2-5-4zM12 6l-4 5 3 1 3-2 5 4m-9 1 4 4"/>',
 go:'<path d="M4 12h16m-6-6 6 6-6 6"/>',check:'<path d="M5 12l5 5L20 6" stroke-width="2.8"/>',
 again:'<path d="M4 10a8.1 8.1 0 1 1 1 7M4 4v6h6"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',
 copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 5V3H4v13h1"/>',
 pin:'<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/>',
 leave:'<path d="M10 4H4v16h6M10 12h11m-4-4 4 4-4 4"/>',
 medal:'<path d="M6 3h12v5a6 6 0 0 1-12 0Zm0 2H2q0 7 6 7m10-7h4q0 7-6 7M12 14v6m-5 1h10"/>',
 plus:'<path d="M12 5v14M5 12h14"/>'
};
function icon(k){return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">'+(shapes[k]||'')+'</svg>'}
const sports={
 tennis:'<circle cx="34" cy="34" r="26" fill="#c6de57"/><path d="M12 44Q43 46 34 8M33 60Q23 26 56 22" fill="none" stroke="#fffde8" stroke-width="4"/><path d="M15 25q2-5 6-7" fill="none" stroke="#ffffc2" stroke-width="3"/>',
 pingpong:'<g transform="rotate(38 34 34)"><rect x="28" y="30" width="12" height="33" rx="3" fill="#ffcf8e"/><ellipse cx="34" cy="26" rx="20" ry="22" fill="#e9554f"/><path fill="#285851" d="M18 38h32q-13 20-32 0Z"/><path d="M22 21q1-6 7-8" fill="none" stroke="#ffaa95" stroke-width="3"/></g><circle cx="50" cy="51" r="9" fill="#fffef3"/>',
 volleyball:'<circle cx="34" cy="34" r="26" fill="#fff6d7"/><path d="M34 34Q19 23 25 10q-16 6-17 21 8 12 26 3ZM34 34q2-19 19-17-8-10-26-8-9 14 7 25Z" fill="#fbbf40"/><path d="M34 34q17 3 18 19 13-13 5-31-12-6-23 12ZM34 34Q10 37 11 46q6 13 26 14 6-15-3-26Z" fill="#4287ba"/><path d="M17 54Q22 38 34 34q12 8 10 23M39 12q-9 9-5 22" fill="none" stroke="#254f5a" stroke-width="1.6"/>',
 badminton:'<g transform="rotate(39 34 34)"><path fill="#f6fff4" d="M10 11q4-6 9-1 5-5 10-1 5-4 10 0 5-4 10 1 5-5 9 1L43 42H25Z"/><path d="M19 10l9 31M29 9l3 32M39 9l-3 32M49 10l-9 31M16 24q16-4 36 0" stroke="#729a8a" stroke-width="1.4"/><path d="M24 40h20v9a10 10 0 0 1-20 0Z" fill="#fff3d2"/><path d="M24 40h20v6H24Z" fill="#177065"/></g><path d="m6 24 7-7M6 33l9-9M44 56l7-7" stroke="#1b6c58" stroke-width="2"/>',
 hoops:'<g transform="rotate(-22 34 34)"><circle cx="34" cy="34" r="26" fill="#f18447"/><path d="M12 45Q39 59 56 22A25 25 0 0 1 12 45" fill="#d86031" stroke="none"/><g fill="none" stroke-width="2.4"><path d="M34 8v52M8 34h52M17 15q23 19 0 38M51 15Q28 34 51 53"/></g><path d="M18 21q-3 3-4 7" stroke="#ffcb85" stroke-width="3"/></g>',
 landlord:'<g transform="rotate(-19 32 36)"><rect x="10" y="11" width="34" height="45" rx="5" fill="#fff"/><path d="M21 16q-10 9 0 7 10 2 0-7zm0 7v3" fill="#173e39"/></g><g transform="rotate(14 43 36)"><rect x="24" y="12" width="34" height="46" rx="5" fill="#fff9e8"/><path d="M41 31c-5-9-19-1 0 13 19-14 5-22 0-13" stroke="#c34b3c" fill="#df5740"/><path stroke="#cb4538" d="m29 24 3-8 3 8m-5-2h4"/></g>',
 chess:'<circle cx="34" cy="38" r="25" fill="#bc7849"/><circle cx="34" cy="32" r="25" fill="#f9dda4"/><circle cx="34" cy="32" r="21" fill="none" stroke="#ac4736" stroke-width="1.7"/><text x="34" y="42" stroke="none" fill="#ae3829" text-anchor="middle" font-family="KaiTi,serif" font-size="29" font-weight="700">帅</text>',
 gomoku:'<path stroke="#ad8c5c" stroke-width="1.5" d="M15 5v58M34 5v58M53 5v58M5 15h58M5 34h58M5 53h58"/><circle cx="23" cy="24" r="15" fill="#293e3c"/><circle cx="45" cy="45" r="15" fill="#fffdf4"/><path stroke="#678581" d="M15 21q1-5 6-5" stroke-width="3"/>'
};
function crest(k){if(k==='full')k='hoops';return '<svg viewBox="0 0 68 68" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round" stroke="#193d39" stroke-width="2.2" fill="none">'+sports[k]+'</svg>'}
return {icon,crest}
})();
