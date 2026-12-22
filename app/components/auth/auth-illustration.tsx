// app/components/auth/auth-illustration.tsx
export function AuthIllustration() {
  return (
    <div className="relative w-full h-full flex items-center justify-center p-8">
      <svg
        viewBox="0 0 400 400"
        className="w-full max-w-sm h-auto"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* پس‌زمینه حباب‌ها */}
        <circle cx="200" cy="200" r="160" fill="white" fillOpacity="0.06" />
        <circle cx="200" cy="200" r="120" fill="white" fillOpacity="0.08" />

        {/* ساختمان‌ها */}
        <g opacity="0.95">
          {/* ساختمان ۱ */}
          <rect x="70" y="180" width="70" height="120" rx="6" fill="white" fillOpacity="0.9" />
          <rect x="82" y="195" width="12" height="12" rx="2" fill="#2f6142" />
          <rect x="102" y="195" width="12" height="12" rx="2" fill="#2f6142" />
          <rect x="82" y="215" width="12" height="12" rx="2" fill="#2f6142" />
          <rect x="102" y="215" width="12" height="12" rx="2" fill="#2f6142" />
          <rect x="82" y="235" width="12" height="12" rx="2" fill="#2f6142" />
          <rect x="102" y="235" width="12" height="12" rx="2" fill="#2f6142" />
          <rect x="88" y="270" width="34" height="30" rx="2" fill="#2f6142" />

          {/* ساختمان ۲ (بلندتر) */}
          <rect x="155" y="120" width="90" height="180" rx="6" fill="white" fillOpacity="0.95" />
          {[140, 165, 190, 215, 240, 265].map((y) =>
            [168, 190, 212].map((x) => (
              <rect key={`${x}-${y}`} x={x} y={y} width="14" height="14" rx="2" fill="#1b3426" />
            )),
          )}
          <rect x="188" y="270" width="24" height="30" rx="2" fill="#1b3426" />

          {/* ساختمان ۳ */}
          <rect x="260" y="200" width="70" height="100" rx="6" fill="white" fillOpacity="0.9" />
          <rect x="272" y="215" width="12" height="12" rx="2" fill="#2f6142" />
          <rect x="292" y="215" width="12" height="12" rx="2" fill="#2f6142" />
          <rect x="272" y="235" width="12" height="12" rx="2" fill="#2f6142" />
          <rect x="292" y="235" width="12" height="12" rx="2" fill="#2f6142" />
          <rect x="278" y="270" width="34" height="30" rx="2" fill="#2f6142" />
        </g>

        {/* خورشید — جیغ */}
        <circle cx="320" cy="90" r="26" fill="#c8ff3d" />
        <circle cx="320" cy="90" r="38" fill="#c8ff3d" fillOpacity="0.25" />

        {/* ابرها */}
        <g fill="white" fillOpacity="0.5">
          <ellipse cx="90" cy="100" rx="30" ry="12" />
          <ellipse cx="110" cy="95" rx="22" ry="10" />
          <ellipse cx="70" cy="98" rx="18" ry="8" />
        </g>

        {/* درخت‌ها */}
        <g>
          <rect x="52" y="290" width="6" height="18" fill="#8b6f47" />
          <circle cx="55" cy="285" r="16" fill="#8ebd9c" />
          <circle cx="48" cy="290" r="11" fill="#3d7a53" />
          <circle cx="62" cy="290" r="11" fill="#3d7a53" />
        </g>
        <g>
          <rect x="340" y="295" width="6" height="15" fill="#8b6f47" />
          <circle cx="343" cy="290" r="14" fill="#8ebd9c" />
          <circle cx="337" cy="295" r="10" fill="#3d7a53" />
          <circle cx="349" cy="295" r="10" fill="#3d7a53" />
        </g>

        {/* زمین */}
        <rect x="30" y="305" width="340" height="4" rx="2" fill="white" fillOpacity="0.4" />

        {/* آدمک‌ها */}
        {/* آدم ۱ — جیغ */}
        <g>
          <circle cx="200" cy="345" r="10" fill="#c8ff3d" />
          <rect x="194" y="358" width="12" height="22" rx="6" fill="#c8ff3d" />
        </g>
        {/* آدم ۲ */}
        <g>
          <circle cx="230" cy="350" r="9" fill="white" />
          <rect x="225" y="361" width="10" height="19" rx="5" fill="white" />
        </g>
      </svg>
    </div>
  );
}