import { useState, useSyncExternalStore } from 'react'
import DemoDrawer from './components/DemoDrawer.jsx'
import { createController } from './lib/controller.js'

const COLORS = {
  idle: 'bg-neutral-600',
  listening: 'bg-blue-700',
  watching: 'bg-green-700',
  alert: 'bg-orange-600',
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="size-28 min-h-16 shrink" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  )
}

// Longer replies (list fallback) get smaller type so nothing is clipped
function textSize(text) {
  if (text.length <= 50) return 'text-4xl'
  if (text.length <= 90) return 'text-3xl'
  if (text.length <= 160) return 'text-2xl'
  return text.length <= 260 ? 'text-lg' : 'text-base'
}

export default function App() {
  const [controller] = useState(createController)
  const view = useSyncExternalStore(controller.subscribe, controller.getView)

  return (
    <main className="relative h-dvh overflow-hidden select-none">
      <button
        type="button"
        onClick={controller.tap}
        aria-label="Microphone"
        className={`flex h-full w-full touch-manipulation flex-col items-center justify-between gap-6 px-5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-24 text-white transition-colors ${COLORS[view.color]}`}
      >
        <span className="flex flex-col gap-1 text-center">
          <span className="text-sm font-semibold tracking-widest uppercase opacity-80">{view.mode}</span>
          <span className="text-2xl font-bold">{view.trip}</span>
        </span>
        <MicIcon />
        <span aria-live="assertive" className={`max-h-[55%] min-h-32 w-full shrink-0 overflow-y-auto text-center leading-tight font-bold text-balance break-words ${textSize(view.alert)}`}>
          {view.alert}
        </span>
      </button>
      <DemoDrawer controller={controller} />
    </main>
  )
}
