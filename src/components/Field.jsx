export default function Field({ label, children, error }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="text-[11px] font-bold text-[#334155]">{label}</span>
      {children}
      {error && <em className="text-[11px] font-normal not-italic text-red-600">{error}</em>}
    </label>
  )
}
