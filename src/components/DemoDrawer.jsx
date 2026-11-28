import { useState, useSyncExternalStore } from 'react'
import { SCENARIOS } from '../lib/demoSynth.js'

function Action({ onClick, children }) {
  return (
    <button type="button" onClick={onClick} className="rounded-lg bg-neutral-800 px-3 py-3 text-sm font-medium active:bg-neutral-600">
      {children}
    </button>
  )
}

function Group({ title, children }) {
  return (
    <section>
      <h2 className="mb-2 text-xs font-semibold tracking-widest text-neutral-400 uppercase">{title}</h2>
      <div className="grid grid-cols-2 gap-2">{children}</div>
    </section>
  )
}

export default function DemoDrawer({ controller }) {
  const [open, setOpen] = useState(false)
  const { heard, music } = useSyncExternalStore(controller.subscribe, controller.getView)

  return (
    <div className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-neutral-950 pb-[env(safe-area-inset-bottom)] text-white shadow-2xl">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full py-4 text-sm font-semibold">
        Demo {open ? '▾' : '▴'}
      </button>
      {open && (
        <div className="max-h-[60dvh] space-y-4 overflow-y-auto px-4 pb-4">
          <p className="truncate text-xs text-neutral-400" title={heard}>Last heard: {heard || '—'}</p>
          <Group title="Station">
            <Action onClick={controller.enterStation}>Enter station</Action>
            <Action onClick={controller.exitStation}>Exit station</Action>
          </Group>
          <Group title="PA announcements">
            {SCENARIOS.map((s) => (
              <Action key={s.id} onClick={() => controller.playAnnouncement(s.id)}>{s.label}</Action>
            ))}
          </Group>
          <Group title="Background music">
            <Action onClick={controller.toggleMusic}>{music ? 'Pause music' : 'Play music'}</Action>
          </Group>
          <Group title="Street">
            <Action onClick={controller.playEv}>Approaching EV</Action>
            <Action onClick={controller.toggleTraffic}>Traffic hum on/off</Action>
            <Action onClick={controller.newOrder}>New order</Action>
          </Group>
        </div>
      )}
    </div>
  )
}
