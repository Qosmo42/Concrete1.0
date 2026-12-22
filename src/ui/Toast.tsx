import { AnimatePresence, motion } from 'framer-motion'
import { create } from 'zustand'

interface ToastState {
  message: string | null
  tone: 'ok' | 'error'
  show: (message: string, tone?: 'ok' | 'error') => void
}

let timer: ReturnType<typeof setTimeout> | undefined
export const useToast = create<ToastState>((set) => ({
  message: null,
  tone: 'ok',
  show: (message, tone = 'ok') => {
    clearTimeout(timer)
    set({ message, tone })
    timer = setTimeout(() => set({ message: null }), 3800)
  },
}))

export const toast = (m: string, tone?: 'ok' | 'error') => useToast.getState().show(m, tone)

export function Toaster() {
  const { message, tone } = useToast()
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-5 z-[100] flex justify-center px-4">
      <AnimatePresence>
        {message && (
          <motion.div
            key={message}
            initial={{ y: -20, opacity: 0, scale: 0.95 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -12, opacity: 0, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className={`glass max-w-md rounded-2xl px-4 py-3 text-sm font-semibold ${tone === 'error' ? 'text-magenta' : ''}`}
            role={tone === 'error' ? 'alert' : 'status'}
          >
            <span className="relative z-[2]">{message}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
