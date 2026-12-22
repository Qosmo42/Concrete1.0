export default function Logo({ size = 46 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label="Lakshmi Kurti Collection emblem"
      style={{ flex: "none" }}
    >
      <circle cx="50" cy="50" r="48" fill="#7B1E2B" />
      <circle cx="50" cy="50" r="43" fill="none" stroke="#D9B878" strokeWidth="1.6" />
      <circle cx="50" cy="50" r="38.5" fill="none" stroke="#FCF8F1" strokeWidth="0.8" opacity="0.75" />
      {/* kurti silhouette */}
      <path
        d="M41 24 L35 27 L28 42 L35 45 L35 76 L65 76 L65 45 L72 42 L65 27 L59 24 Q50 31 41 24 Z"
        fill="#FCF8F1"
      />
      <path d="M50 31 L50 70" stroke="#7B1E2B" strokeWidth="2" />
      <circle cx="50" cy="38" r="1.7" fill="#B88A3B" />
      <circle cx="50" cy="46" r="1.7" fill="#B88A3B" />
      <circle cx="50" cy="54" r="1.7" fill="#B88A3B" />
      <path d="M35 73 L65 73" stroke="#B88A3B" strokeWidth="2" />
      <path d="M28 82 Q50 89 72 82" fill="none" stroke="#D9B878" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
