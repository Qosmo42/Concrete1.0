import React from "react";

export default function Mascot() {
  return (
    <svg
      viewBox="0 0 340 230"
      aria-hidden="true"
      fill="#fff9eb"
      stroke="#181623"
      strokeWidth="5"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <circle cx="175" cy="118" r="99" fill="#d6ff43" />
      <path
        d="M10 144l62-28-34 32 24 2-56 26 29-31zM267 20l9 22 22 8-22 7-9 23-7-23-21-7 21-8z"
        fill="#fff9eb"
      />
      <g className="float" transform="rotate(-8 170 110)">
        <path d="M125 157Q74 212 97 245H256Q260 202 212 157" fill="#ff705e" />
        <path d="M108 168l67 46 62-45-22-21h-88z" fill="#181623" />
        <path d="M88 123Q69 76 100 27L147 66Q167 59 194 64L242 29Q262 81 245 118Q269 184 170 187Q73 183 88 123Z" />
        <path
          d="M98 71l6-26 23 21zm115-3 24-20 2 28z"
          fill="#ff705e"
          strokeWidth="3"
        />
        <path d="M79 122C65 7 267 4 257 124" fill="none" strokeWidth="14" />
        <path
          d="M79 122C65 7 267 4 257 124"
          fill="none"
          stroke="#bfa7ff"
          strokeWidth="5"
        />
        {[84, 252].map((x) => (
          <g key={x}>
            <rect
              x={x - 15}
              y="103"
              width="31"
              height="58"
              rx="14"
              fill="#ff705e"
            />
            <path d={`M${x} 119v23`} />
          </g>
        ))}
        <path d="M134 84l20 12 19-16 10 15 20-16" fill="none" />
        {[133, 205].map((x) => (
          <g key={x}>
            <ellipse cx={x} cy="126" rx="12" ry="18" fill="#181623" />
            <path
              d={`M${x} 113l3 8 7 3-7 3-3 9-3-9-7-3 7-3z`}
              stroke="none"
              fill="#fff9eb"
            />
            <ellipse
              cx={x}
              cy="150"
              rx="13"
              ry="5"
              stroke="none"
              fill="#ff9588"
            />
          </g>
        ))}
        <path d="M154 148q7 12 15 0 8 12 15 0" fill="none" />
        <path d="M130 182l7 35m73-35-7 35" />
      </g>
      <path d="M293 140l9 24 23 9-23 9-9 23-9-23-24-9 24-9z" fill="#ff705e" />
    </svg>
  );
}
