export default function StillPlanet() {
  return (
    <svg aria-hidden="true" viewBox="0 0 600 540"
      className="h-full w-full">
      <defs>
        <radialGradient id="halo">
          <stop stopColor="#288cff" stopOpacity=".55" />
          <stop offset=".58" stopColor="#1379ec" stopOpacity=".26" />
          <stop offset="1" stopColor="#0055ce" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="surface" cx=".69" cy=".73" r=".77">
          <stop stopColor="#000104" />
          <stop offset=".57" stopColor="#01040b" />
          <stop offset=".8" stopColor="#061832" />
          <stop offset=".95" stopColor="#1858a5" />
          <stop offset="1" stopColor="#83d4ff" />
        </radialGradient>
        <radialGradient id="rim">
          <stop offset=".85" stopColor="#278bff" stopOpacity="0" />
          <stop offset=".974" stopColor="#388fff" stopOpacity=".42" />
          <stop offset=".996" stopColor="#b1eeff" />
          <stop offset="1" stopColor="#fff" />
        </radialGradient>
        <linearGradient id="light" x2=".75" y2=".68">
          <stop stopColor="white" />
          <stop offset=".42" stopColor="#888" />
          <stop offset=".9" stopColor="#090909" />
        </linearGradient>
        <mask id="sunlight"><circle cx="300" cy="268" r="176" fill="url(#light)" /></mask>
        <filter id="clouds" colorInterpolationFilters="sRGB">
          <feTurbulence baseFrequency=".025 .075" numOctaves="5" seed="12" />
          <feColorMatrix values="0 0 0 0 .61 0 0 0 0 .8 0 0 0 0 1 2 0 0 0 -.93" />
        </filter>
        <filter id="bloom"><feGaussianBlur stdDeviation="4" /></filter>
      </defs>
      <circle cx="250" cy="210" r="250" fill="url(#halo)" />
      <g transform="rotate(-24 300 268)" fill="none" stroke="#86caff">
        <ellipse cx="300" cy="268" rx="296" ry="65" opacity=".32" />
        <ellipse cx="300" cy="268" rx="277" ry="56" opacity=".16" />
      </g>
      <circle cx="300" cy="268" r="176" fill="url(#surface)" />
      <g mask="url(#sunlight)">
        <rect x="120" y="88" width="360" height="360" filter="url(#clouds)" opacity=".52" />
        <circle cx="300" cy="268" r="176" fill="url(#rim)" />
      </g>
      <g transform="rotate(-24 300 268)" fill="none" stroke="#98d7ff">
        <path d="M4 268a296 65 0 0 0 592 0" opacity=".65" />
        <path d="M23 268a277 56 0 0 0 554 0" opacity=".23" />
        <circle cx="92" cy="314.25" r="8" fill="#238aff" filter="url(#bloom)" />
        <circle cx="92" cy="314.25" r="4" fill="white" />
      </g>
    </svg>
  );
}

