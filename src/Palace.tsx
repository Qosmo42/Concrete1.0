import React from "react";
export function Palace({ variant = 0 }: { variant?: number }) {
  const [sky, sun, far, plaster, shadow, outline, trees] = [
    [
      "#ffe8d7",
      "#ffc164",
      "#eeae90",
      "#ffe1b0",
      "#d7856b",
      "#a14a47",
      "#804344",
    ],
    [
      "#e1eee4",
      "#f2c579",
      "#9fbdac",
      "#fff2cb",
      "#7fa694",
      "#366a65",
      "#275952",
    ],
    [
      "#f3e6f0",
      "#ffc791",
      "#c49db4",
      "#ffe4c4",
      "#c07e94",
      "#864963",
      "#623950",
    ],
  ][variant % 3];
  function arch(x: number, y: number, w: number, h: number, fill: string) {
    return (
      <path
        transform={
          "translate(" + x + " " + y + ") scale(" + w / 14 + " " + h / 25 + ")"
        }
        d="M-7 25V11 Q-8 8 -5 7Q-6 4 -3 4Q-2 1 0 0Q2 1 3 4Q6 4 5 7Q8 8 7 11V25Z"
        fill={fill}
      />
    );
  }
  function tower(x: number, y: number, k: number) {
    return (
      <g
        transform={"translate(" + x + " " + y + ") scale(" + k + ")"}
        stroke={outline}
        strokeWidth=".6"
      >
        <path fill={plaster} d="M-27 175V0H27V175Z" />
        <rect x="-26" y="0" width="9" height="145" fill={shadow} opacity=".6" />
        <path
          fill={shadow}
          d="M-23 0C-33 -24 -5 -23 0 -39C5 -23 33 -24 23 0Z"
        />
        {[-15, -8, 0, 8, 15].map((u) => (
          <path
            key={u}
            d={"M" + u + " 0Q" + u * 1.5 + " -14 0 -38"}
            fill="none"
            stroke={plaster}
          />
        ))}
        <path d="M0 -53V-34M-7 -37H7" strokeWidth="1.6" />
        <circle cy="-43" r="2" fill={sun} />
        <path fill={plaster} d="M-32 -2H32L27 3H-27ZM-30 31H30V35H-30Z" />
        {[-17, 0, 17].map((v) => (
          <g key={v}>
            {arch(v, 7, 12, 22, outline)}
            {arch(v + 1, 10, 9, 19, shadow)}
          </g>
        ))}
        {[-21, -7, 7, 21].map((v) => (
          <rect key={v} x={v - 2} y="39" width="4" height="3" fill={outline} />
        ))}
        {arch(0, 48, 30, 52, shadow)}
        {arch(0, 51, 24, 49, outline)}
      </g>
    );
  }
  function tree(x: number, y: number, k: number) {
    return (
      <g
        transform={"translate(" + x + " " + y + ") scale(" + k + ")"}
        fill={trees}
      >
        <path d="M-1 80L-3 -1H3L1 80" />
        {[-80, -53, -25, 7, 39, 68, 95].map((a) => (
          <g key={a} transform={"rotate(" + a + ")"}>
            <path d="M0 0Q-12 -27 0 -48Q6 -38 5 -32L2 -34L6 -28L2 -30Q9 -19 0 0" />
          </g>
        ))}
      </g>
    );
  }
  return (
    <svg
      viewBox="0 0 540 195"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <rect width="540" height="195" fill={sky} />
      <circle cx={variant === 1 ? 392 : 164} cy="73" r="50" fill={sun} />
      {Array.from({ length: 38 }, (_, i) => (
        <circle
          key={i}
          cx={(i * 79) % 540}
          cy={(i * 41) % 135}
          r={i % 3 === 1 ? 1.3 : 0.7}
          fill="#fff"
        />
      ))}
      <path
        d="M0 121Q42 79 102 112T219 109Q269 74 329 92T460 90Q510 69 540 89V195H0Z"
        fill={far}
        opacity=".53"
      />
      {Array.from({ length: 7 }, (_, i) => (
        <path
          key={i}
          transform={
            "translate(" + (105 + i * 48) + " " + (19 + ((i * 13) % 38)) + ")"
          }
          d="M-5 0Q-1 0 0 3Q1 0 6 -1"
          fill="none"
          stroke={outline}
          strokeWidth="1.2"
        />
      ))}
      <rect x="38" y="142" width="460" height="55" fill={plaster} />
      {Array.from({ length: 22 }, (_, i) => (
        <g key={i}>{arch(51 + i * 21, 149, 15, 32, shadow)}</g>
      ))}
      {tower(94, 123, 0.64)}
      {tower(446, 123, 0.64)}
      {tower(191, 106, 0.83)}
      {tower(349, 106, 0.83)}
      <path fill={plaster} stroke={outline} d="M189 195V120H351V195Z" />
      {Array.from({ length: 12 }, (_, i) => (
        <g key={i}>
          {arch(197 + i * 13.35, 126, 9, 21, outline)}
          {arch(197 + i * 13.35, 154, 10, 29, shadow)}
        </g>
      ))}
      {tower(236, 90, 0.64)}
      {tower(304, 90, 0.64)}
      {tower(270, 73, 1.19)}
      <path d="M222 196V125H318V196" fill={plaster} stroke={outline} />
      {arch(270, 129, 69, 66, outline)}
      {arch(270, 134, 60, 64, shadow)}
      {arch(270, 140, 50, 55, outline)}
      <path d="M217 120H323L318 126H222Z" fill={shadow} stroke={outline} />
      {tree(485, 101, 0.94)}
      {tree(42, 79, 1.35)}
      {tree(88, 133, 0.78)}
      {tree(523, 57, 1.55)}
      {Array.from({ length: 34 }, (_, i) => (
        <circle
          key={i}
          fill={trees}
          cx={i * 17}
          cy={175 + ((i * 29) % 18) + Math.sin(i * 0.32) * 15}
          r={i > 11 && i < 21 ? 0 : 19 + (i % 9)}
        />
      ))}
    </svg>
  );
}
