import { AnimatePresence, motion } from 'motion/react'
import { CheckCircle2, CircleAlert } from 'lucide-react'
import { create } from 'zustand'

interface ToastState {
  message: string | null
  tone: 'ok' | 'error'
  id: number
  show: (message: string, tone?: 'ok' | 'error') => void
}

export const useToast = create<ToastState>((set, get) => ({
  message: null,
  tone: 'ok',
  id: 0,
  show: (message, tone = 'ok') => {
    const id = get().id + 1
    set({ message, tone, id })
    setTimeout(() => get().id === id && set({ message: null }), tone === 'error' ? 9000 : 2600)
  },
}))

export const toast = (message: string, tone?: 'ok' | 'error') =>
  useToast.getState().show(message, tone)

export function ToastHost() {
  const { message, tone, id } = useToast()
  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-4"
      style={{ top: 'calc(env(safe-area-inset-top) + 12px)' }}
      aria-live="polite"
    >
      <AnimatePresence>
        {message && (
          <motion.div
            key={id}
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -20, opacity: 0 }}
            className="glass-bar flex max-w-md items-center gap-2 rounded-3xl px-4 py-2.5 text-sm font-medium"
          >
            {tone === 'ok' ? (
              <CheckCircle2 size={18} className="text-income" aria-hidden />
            ) : (
              <CircleAlert size={18} className="shrink-0 text-expense" aria-hidden />
            )}
            {message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
