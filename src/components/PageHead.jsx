export default function PageHead({ eyebrow, title, sub, children }) {
  return (
    <div className="page-head flex flex-col justify-between md:flex-row md:items-start print:hidden">
      <div>
        {eyebrow && <small className="text-[10px] font-bold tracking-[0.08em] text-primary">{eyebrow}</small>}
        <h1 className="page-title font-semibold tracking-[-0.02em]">{title}</h1>
        {sub && <p className="text-[13px] text-muted">{sub}</p>}
      </div>
      {children}
    </div>
  )
}
