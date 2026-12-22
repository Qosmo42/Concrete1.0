export const Mug = () => (
  <svg className="mug" viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <clipPath id="mug-glass">
        <rect x="15" y="15" width="28" height="37" rx="7" />
      </clipPath>
    </defs>
    <g className="mug-body">
      <path
        className="mug-line"
        d="M43 26h4.5a6 6 0 0 1 6 6v6a6 6 0 0 1-6 6H43"
      />
      <g clipPath="url(#mug-glass)">
        <rect className="mug-air" x="15" y="15" width="28" height="37" />
        <g className="mug-liquid">
          <rect className="mug-beer" x="-6" y="27" width="70" height="60" />
          <path
            className="mug-foam"
            d="M-6 21h70v7a5 5 0 0 1-10 0 5 5 0 0 1-10 0 5 5 0 0 1-10 0 5 5 0 0 1-10 0 5 5 0 0 1-10 0 5 5 0 0 1-10 0 5 5 0 0 1-10 0Z"
          />
        </g>
      </g>
      <rect className="mug-line" x="15" y="15" width="28" height="37" rx="7" />
      <g className="mug-eyes">
        <circle cx="24" cy="40" r="2.6" />
        <circle cx="34" cy="40" r="2.6" />
      </g>
    </g>
  </svg>
)
