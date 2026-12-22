const items = [
  "Pure Cotton",
  "Hand-finished in Surat",
  "The Rail",
  "7-Day Returns",
  "Try the Look",
  "Festive Edit",
  "Free Shipping over ₹999",
];

export default function Marquee() {
  return (
    <div className="marquee" aria-hidden="true">
      <div className="marquee-track">
        {[0, 1].map((half) => (
          <span key={half} style={{ display: "contents" }}>
            {[...items, ...items].map((item, i) => (
              <span className="marquee-item" key={`${half}-${i}`}>
                {item} <span style={{ color: "var(--gold)", fontSize: 13 }}>✦</span>
              </span>
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}
