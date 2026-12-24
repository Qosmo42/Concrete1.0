import { useId } from 'react'
import { cn } from '@/lib/utils'

interface PosTerminalProps {
  src: string
  alt: string
  className?: string
  eager?: boolean
  /** Chữ nhỏ in trên viền dưới màn hình. */
  label?: string
}

/**
 * Máy POS để bàn: màn hình viền đen khung nhôm, chân đế nghiêng có lỗ luồn dây và đế phẳng.
 * Mọi kích thước tính theo cqw nên co giãn theo chiều rộng của khối chứa.
 * Ảnh màn hình có tỉ lệ 1600×636.
 */
function PosTerminal({ src, alt, className, eager, label = 'HB Tech' }: PosTerminalProps) {
  const id = useId().replace(/:/g, '')

  return (
    <div className={cn('@container relative w-full', className)}>
      {/* Bóng đổ dưới đế */}
      <div className="absolute bottom-[-1.2cqw] left-1/2 h-[4cqw] w-[56cqw] -translate-x-1/2 rounded-[50%] bg-black/25 blur-[2cqw]" />

      {/* Màn hình */}
      <div className="relative z-10 rounded-[2.2cqw] bg-gradient-to-b from-[#f1f2f4] via-[#c9ccd1] to-[#a7abb1] p-[0.4cqw] shadow-[0_3cqw_5cqw_-2cqw_rgba(16,24,40,0.45)]">
        <div className="rounded-[1.9cqw] bg-gradient-to-b from-[#1a1d22] to-[#090a0c] px-[1.3cqw] pt-[1.3cqw] pb-[3.4cqw]">
          <div className="relative overflow-hidden rounded-[0.5cqw] bg-[#f6f8fb]">
            <img
              src={src}
              alt={alt}
              width={1600}
              height={636}
              loading={eager ? 'eager' : 'lazy'}
              decoding="async"
              className="block h-auto w-full"
            />
            {/* Ánh phản chiếu kính */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/14 via-transparent to-transparent" />
          </div>
          <div className="mt-[0.9cqw] text-center text-[1.5cqw] leading-none font-bold tracking-wide text-white/85">
            {label}
          </div>
        </div>
      </div>

      {/* Chân đế */}
      <svg viewBox="0 0 200 120" className="relative mx-auto -mt-[1cqw] block w-[21cqw]" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}-neck`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#9da2a9" />
            <stop offset="0.25" stopColor="#e4e6e9" />
            <stop offset="0.6" stopColor="#c3c7cc" />
            <stop offset="1" stopColor="#8e939a" />
          </linearGradient>
          <mask id={`${id}-hole`}>
            <rect width="200" height="120" fill="white" />
            <ellipse cx="100" cy="48" rx="24" ry="27" fill="black" />
          </mask>
        </defs>
        <path
          d="M46 0 H154 L146 92 Q145 112 172 120 H28 Q55 112 54 92 Z"
          fill={`url(#${id}-neck)`}
          mask={`url(#${id}-hole)`}
        />
        <ellipse cx="100" cy="48" rx="24" ry="27" fill="none" stroke="#7d828a" strokeWidth="3" />
        <ellipse cx="100" cy="49.5" rx="22.5" ry="25.5" fill="none" stroke="#f4f5f7" strokeOpacity="0.7" strokeWidth="1.5" />
      </svg>

      {/* Đế */}
      <svg viewBox="0 0 520 44" className="relative mx-auto -mt-[0.2cqw] block w-[52cqw]" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}-top`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#cfd2d6" />
            <stop offset="1" stopColor="#eef0f2" />
          </linearGradient>
          <linearGradient id={`${id}-front`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#8f949b" />
            <stop offset="0.5" stopColor="#c2c6cb" />
            <stop offset="1" stopColor="#8f949b" />
          </linearGradient>
        </defs>
        <path d="M58 0 H462 L520 26 H0 Z" fill={`url(#${id}-top)`} />
        <path d="M0 26 H520 V34 Q520 44 508 44 H12 Q0 44 0 34 Z" fill={`url(#${id}-front)`} />
      </svg>
    </div>
  )
}

export default PosTerminal
