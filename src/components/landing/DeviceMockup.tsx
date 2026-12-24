import PosTerminal from '@/components/project/PosTerminal'
import { POS_PRODUCTS, POS_SCREEN_IMAGE, QR_FOOD_IMAGE } from '@/constants/landing'
import { useScaleToFit } from '@/hooks/useScaleToFit'
import QrCode from './QrCode'

/** Width/height the mockup is drawn at; it is scaled to fit its container. */
const STAGE_WIDTH = 800
const STAGE_HEIGHT = 440

const SIDEBAR_ITEMS = ['🛒 Bán hàng', '📋 Đơn hàng', '🪑 Bàn / Khu vực', '📖 Thực đơn', '📦 Kho hàng', '📊 Báo cáo', '⚙️ Cài đặt']
const CATEGORIES = ['Món nhậu', 'Hải sản', 'Bia - Nước', 'Combo']
const ORDER_LINES = [
  ['Tôm nướng', 'x1', '129.000đ'],
  ['Ốc hương', 'x1', '139.000đ'],
  ['Bia Sài Gòn', 'x2', '50.000đ'],
]

function Laptop() {
  return (
    <div className="absolute top-[6px] left-[135px] w-[545px]">
      <div className="rounded-[18px] bg-[#1d1f22] p-[10px] pb-[14px] shadow-[0_30px_50px_-20px_rgba(0,0,0,.45)] ring-1 ring-black/40">
        <div className="flex h-[318px] overflow-hidden rounded-[6px] bg-[#f6f8f6]">
          <aside className="w-[96px] shrink-0 bg-gradient-to-b from-[#123d2a] to-[#0d2f20] px-[6px] py-[10px] text-white">
            <div className="mb-[14px] flex items-center gap-[5px] px-[4px]">
              <span className="grid size-[18px] place-items-center rounded-full bg-amber-400 text-[9px]">🦐</span>
              <div className="leading-none">
                <div className="text-[9px] font-bold">Biển Đồng</div>
                <div className="text-[6px] opacity-70">Restaurant</div>
              </div>
            </div>
            <div className="space-y-[3px] text-[7.5px] font-medium">
              {SIDEBAR_ITEMS.map((item, i) => (
                <div
                  key={item}
                  className={i === 0 ? 'rounded-[4px] bg-brand-500 px-[6px] py-[6px]' : 'px-[6px] py-[6px] opacity-85'}
                >
                  {item}
                </div>
              ))}
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col p-[9px]">
            <div className="mb-[8px] flex items-center justify-between">
              <h3 className="text-[12px] font-bold">Bán hàng</h3>
              <div className="flex gap-[5px] text-[8px] text-ink/60">
                <span>👤</span>
                <span>🔔</span>
                <span>⇱</span>
              </div>
            </div>
            <div className="flex flex-1 gap-[7px]">
              <div className="min-w-0 flex-1">
                <div className="mb-[7px] flex gap-[4px] text-[6px] text-ink/70">
                  <span className="rounded-[3px] bg-brand-600 px-[7px] py-[4px] font-semibold text-white">Tất cả</span>
                  {CATEGORIES.map((c) => (
                    <span key={c} className="px-[5px] py-[4px]">
                      {c}
                    </span>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-[6px]">
                  {POS_PRODUCTS.map((p) => (
                    <div key={p.name} className="overflow-hidden rounded-[5px] border border-black/5 bg-white shadow-sm">
                      <img src={p.image} alt={p.name} className="h-[54px] w-full bg-brand-100 object-cover" />
                      <div className="px-[5px] pt-[4px] pb-[5px]">
                        <div className="text-[6.5px] font-medium">{p.name}</div>
                        <div className="mt-[2px] flex items-center justify-between">
                          <b className="text-[7px]">{p.price}</b>
                          <span className="grid size-[11px] place-items-center rounded-full border border-brand-600 text-[8px] leading-none text-brand-600">
                            +
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex w-[124px] flex-col rounded-[5px] border border-black/5 bg-white p-[7px] text-[6.5px] shadow-sm">
                <div className="mb-[8px] flex justify-between border-b border-black/5 pb-[6px] text-[7.5px] font-bold">
                  <span>Bàn B03</span>
                  <span className="font-normal text-ink/60">3 món</span>
                </div>
                <div className="space-y-[9px]">
                  {ORDER_LINES.map(([name, qty, price]) => (
                    <div key={name} className="flex justify-between">
                      <span>{name}</span>
                      <span>{qty}</span>
                      <span>{price}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-auto">
                  <div className="mb-[7px] flex items-center justify-between border-t border-black/5 pt-[7px]">
                    <span className="text-[5.5px] text-ink/60">Tổng thanh toán</span>
                    <b className="text-[8px]">318.000đ</b>
                  </div>
                  <div className="rounded-[4px] bg-brand-600 py-[7px] text-center text-[7.5px] font-semibold text-white">
                    Thanh toán
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="relative -mx-[34px] h-[16px] rounded-b-[14px] bg-gradient-to-b from-[#d4d7db] via-[#b8bcc1] to-[#8c9096] shadow-[0_14px_20px_-8px_rgba(0,0,0,.45)]">
        <div className="absolute top-0 left-1/2 h-[6px] w-[80px] -translate-x-1/2 rounded-b-[8px] bg-[#9fa3a8]" />
      </div>
    </div>
  )
}

function Phone() {
  return (
    <div className="absolute top-[148px] left-[45px] w-[122px] -rotate-1">
      <div className="rounded-[22px] bg-[#16181b] p-[5px] shadow-[0_25px_40px_-15px_rgba(0,0,0,.55)]">
        <div className="relative overflow-hidden rounded-[18px] bg-white px-[7px] pt-[16px] pb-[8px] text-center">
          <div className="absolute top-[5px] left-1/2 h-[6px] w-[34px] -translate-x-1/2 rounded-full bg-black" />
          <div className="text-[15px] leading-none">🦐</div>
          <div className="mt-[3px] text-[9px] leading-tight font-bold">Biển Đồng</div>
          <div className="text-[7px] font-semibold text-ink/70">QR Order</div>
          <img src={QR_FOOD_IMAGE} alt="Món ăn" className="mt-[5px] h-[48px] w-full rounded-[6px] bg-brand-100 object-cover" />
          <div className="relative mx-auto -mt-[14px] w-[48px] rounded-[4px] bg-white p-[3px] shadow">
            <QrCode />
          </div>
          <div className="mt-[7px] rounded-[5px] bg-brand-600 py-[5px] text-[6.5px] font-semibold text-white">Xem thực đơn</div>
          <div className="mt-[4px] rounded-[5px] border border-brand-600 py-[4px] text-[6.5px] font-semibold text-brand-700">
            Đặt món ngay
          </div>
        </div>
      </div>
    </div>
  )
}

function PosStation() {
  return (
    <div className="absolute top-[250px] left-[525px] w-[280px]">
      <PosTerminal src={POS_SCREEN_IMAGE} alt="" eager />
    </div>
  )
}

function DeviceMockup() {
  const { ref, scale } = useScaleToFit<HTMLDivElement>(STAGE_WIDTH)

  return (
    <div ref={ref} className="relative w-full" style={{ aspectRatio: `${STAGE_WIDTH} / ${STAGE_HEIGHT}` }} aria-hidden="true">
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT, transform: `scale(${scale})` }}
      >
        <div className="absolute right-[-40px] bottom-[-10px] left-[20px] h-[110px] bg-[radial-gradient(50%_60%_at_50%_70%,rgba(160,120,70,.35),transparent_75%)]" />
        <Laptop />
        <Phone />
        <PosStation />
      </div>
    </div>
  )
}

export default DeviceMockup
