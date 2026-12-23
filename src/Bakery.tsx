import React from "react";
export function Bakery() {
  return (
    <svg
      viewBox="0 0 440 145"
      className="bakery"
      aria-hidden="true"
      preserveAspectRatio="xMidYMax slice"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#ffebd9" />
          <stop offset="1" stopColor="#fff4df" />
        </linearGradient>
        <pattern
          id="brick"
          width="20"
          height="11"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M0 1h20M0 6h20M5 1v5m10 0v5"
            fill="none"
            stroke="#ca8461"
            opacity=".31"
            strokeWidth=".65"
          />
        </pattern>
        <pattern id="lines" width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M0 4L4 0" stroke="#753e2c" opacity=".32" strokeWidth=".7" />
        </pattern>
        <g id="pot" stroke="#56382e" strokeWidth="1.2" strokeLinejoin="round">
          <path
            fill="#79835c"
            d="M0 0q-19-6-12-21q6 1 9 11q-7-17 2-26q6 4 5 21q6-14 11-10q3 17-15 25Z"
          />
          <path d="M0 0v-25M0-3l-9-12M0-5l11-13" fill="none" />
          <path d="M-10-3H10L7 13H-7Z" fill="#d87950" />
          <path d="M-12-5H12V0H-12Z" fill="#f9ba87" />
        </g>
        <g id="loaf">
          <path d="M0 0q0-13 14-10Q23-8 23 0Z" fill="#f6ae57" />
          <path d="M6-9l3 4m2-5 3 4m2-3 3 4" stroke="#955131" />
        </g>
        <g id="tree">
          <path
            d="M9 0q-19-7-12-21q-10-5-5-18q-4-12 5-16q-1-13 9-15q7-24 15-5q12 5 9 21q10 6 5 17q11 10 0 17q3 23-26 20Z"
            fill="#e7b789"
          />
          <path
            d="M14 19v-82m0 31L0-48m14 33L29-37M14-45l10-11M14-7L1-25"
            fill="none"
            stroke="#956b50"
            strokeWidth="1.4"
          />
        </g>
      </defs>
      <rect width="440" height="145" fill="url(#sky)" />
      <circle cx="312" cy="60" r="41" fill="#ffbf87" />
      <g fill="#fff9ee" stroke="#d79d73" strokeWidth=".8">
        <path d="M19 35q6-7 17-6q11-19 28-6q15-5 18 6l19 6Z" />
        <path d="M337 43q12-9 24-7q5-15 25-7l12 3q10-2 13 5l22 6Z" />
      </g>
      <g stroke="#b98265" fill="#f7d4b3" strokeLinejoin="round">
        {[
          [-10, 68],
          [44, 88],
          [95, 57],
          [285, 79],
          [349, 66],
          [401, 87],
        ].map(([x, y]) => (
          <g key={x} transform={"translate(" + x + " " + y + ")"}>
            <path d="M0 76V0h54v80M-4 0h62v-4H-4Z" />
            {[6, 24, 42].map((i) => (
              <path
                key={i}
                d={"M" + i + " 9h8v18h-8Zm0 26h8v18h-8Z"}
                fill="#ffebca"
              />
            ))}
          </g>
        ))}
        <use href="#tree" x="39" y="119" />
        <use href="#tree" x="355" y="122" />
        <use href="#tree" x="75" y="125" />
      </g>
      <g
        stroke="#55352b"
        fill="none"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M0 139H440M73 143h263" stroke="#ab7352" />
        <path d="M122 137V41l21-13h150l18 13v96Z" fill="#f8b67f" />
        <path
          d="M122 137V41l21-13h150l18 13v96Z"
          fill="url(#brick)"
          stroke="none"
        />
        <path d="M117 35h199v6H117ZM127 29h179v6H127Z" fill="#b45235" />
        <path d="M188 35V21q30-23 60 0v14" fill="#ffdea4" />
        <path d="M195 34v-9q23-19 46 0v9" stroke="#b77450" />
        <path
          d="M207 29c0-8 8-11 11-5 3-6 12-3 11 5l-2 3h-18Z"
          fill="#dc8f44"
        />
        <path d="M215 25l-2 4m9-4-2 4" />
        <path d="M133 67h167v69H133Z" fill="#613e33" />
        <path d="M139 73h93v48h-93Z" fill="#f5d4a6" />
        <path d="M139 73h93v48h-93Z" fill="url(#lines)" />
        <path d="M139 99h92v4h-92Zm0 18h93v4h-93Z" fill="#9c513a" />
        {[142, 172, 203].map((x) => (
          <g key={x}>
            <use href="#loaf" x={x} y="99" />
            <use href="#loaf" x={x + 1} y="117" />
            <path d={"M" + (x - 4) + " 74v46"} />
          </g>
        ))}
        <path d="M243 72h51v63h-51Z" fill="#a55136" />
        <path d="M248 77h41v39h-41Z" fill="#ffda9d" />
        <path d="M248 120h41v11h-41Z" fill="url(#lines)" />
        <path d="M258 96l10-9 10 9m-22 0h25v11h-25Z" fill="#fffae9" />
        <path d="M262 101h12" />
        <circle cx="247" cy="116" r="1.7" fill="#ffd68d" />
        {Array.from({ length: 13 }, (_, n) => (
          <path
            key={n}
            fill={n % 2 ? "#ffefd2" : "#da5a38"}
            d={
              "M" +
              (125 + n * 14) +
              " 43h14L" +
              (119 + (n + 1) * 15) +
              " 65v4q-7 10-15 0v-4Z"
            }
          />
        ))}
        <path d="M119 65h195M121 137h191M129 141h189" />
        <use href="#pot" x="128" y="126" />
        <use href="#pot" x="307" y="127" />
        <path d="M91 136l8-31h15l5 31M94 131h23" fill="#bb7046" />
        <path d="M96 130l5-22h11l4 22Z" fill="#524b38" />
        <path
          d="M102 115h8m-9 5h10m-11 4h12"
          stroke="#fff0ce"
          strokeWidth=".9"
        />
        <path
          d="M334 137V84m-5 53h10m-9-53h8l3-16h-14Zm-5-16h18l-9-8Z"
          fill="#fff0b2"
        />
        <path
          d="M86 15q5-2 8 3q2-6 8-5m-1 10q4-2 6 2q1-4 6-4m224 0q5-1 8 4q1-5 6-6"
          strokeWidth="1.2"
        />
      </g>
    </svg>
  );
}
