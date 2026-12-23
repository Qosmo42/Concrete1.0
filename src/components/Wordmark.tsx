export default function Wordmark({ className = '' }: { className?: string }) {
  return <span className={`inline-flex items-center font-black leading-none tracking-[-0.055em] text-ink ${className}`}>stoop<span aria-hidden className="ml-1.5 inline-block h-[0.23em] w-[0.23em] rounded-full bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,.12)]"/></span>
}
