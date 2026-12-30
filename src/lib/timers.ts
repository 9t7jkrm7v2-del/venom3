import { useSyncExternalStore } from 'react'
import { isNative } from '../native/platform'

/**
 * Timers are stored as absolute timestamps (not "seconds left") in localStorage,
 * so the right value is restored after screen lock, app switch, or reload.
 */
export type TimerId = 'rest' | 'manual' | 'cardio'
export interface TimerState {
  mode: 'countdown' | 'stopwatch'
  running: boolean
  startedAt?: number // stopwatch start (adjusted for pauses)
  endAt?: number // countdown end
  pausedLeft?: number // ms left when paused (countdown) / elapsed when paused (stopwatch)
  duration?: number // ms, for countdown progress
  label?: string
  firedFor?: number // endAt that already fired the alarm
}
type Store = Record<TimerId, TimerState | undefined>
const KEY = 'venom.timers.v1'

function load(): Store {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch { return {} as Store }
}
let state: Store = typeof localStorage !== 'undefined' ? load() : ({} as Store)
const subs = new Set<() => void>()
function commit(next: Store) { state = next; try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ } subs.forEach((f) => f()) }
const set = (id: TimerId, t: TimerState | undefined) => commit({ ...state, [id]: t })

export const timers = {
  get: (id: TimerId) => state[id],
  startCountdown(id: TimerId, ms: number, label?: string) {
    unlockAudio()
    set(id, { mode: 'countdown', running: true, endAt: Date.now() + ms, duration: ms, label })
  },
  startStopwatch(id: TimerId, label?: string) {
    unlockAudio()
    set(id, { mode: 'stopwatch', running: true, startedAt: Date.now(), label })
  },
  pause(id: TimerId) {
    const t = state[id]; if (!t || !t.running) return
    if (t.mode === 'countdown') set(id, { ...t, running: false, pausedLeft: Math.max(0, (t.endAt ?? 0) - Date.now()) })
    else set(id, { ...t, running: false, pausedLeft: Date.now() - (t.startedAt ?? Date.now()) })
  },
  resume(id: TimerId) {
    const t = state[id]; if (!t || t.running) return
    if (t.mode === 'countdown') set(id, { ...t, running: true, endAt: Date.now() + (t.pausedLeft ?? 0), pausedLeft: undefined })
    else set(id, { ...t, running: true, startedAt: Date.now() - (t.pausedLeft ?? 0), pausedLeft: undefined })
  },
  adjust(id: TimerId, deltaMs: number) {
    const t = state[id]; if (!t || t.mode !== 'countdown') return
    if (t.running) {
      const endAt = Math.max(Date.now(), (t.endAt ?? Date.now()) + deltaMs)
      set(id, { ...t, endAt, duration: Math.max((t.duration ?? 0) + deltaMs, endAt - Date.now()) })
    } else set(id, { ...t, pausedLeft: Math.max(0, (t.pausedLeft ?? 0) + deltaMs), duration: Math.max(0, (t.duration ?? 0) + deltaMs) })
  },
  clear(id: TimerId) { set(id, undefined) },
  markFired(id: TimerId) { const t = state[id]; if (t) set(id, { ...t, firedFor: t.endAt }) },
  subscribe(f: () => void) { subs.add(f); return () => subs.delete(f) },
  snapshot: () => state,
  /** for tests */
  _reset() { commit({} as Store) },
}
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); subs.forEach((f) => f()) } })

export function remainingMs(t: TimerState | undefined, now = Date.now()): number {
  if (!t || t.mode !== 'countdown') return 0
  return t.running ? Math.max(0, (t.endAt ?? now) - now) : (t.pausedLeft ?? 0)
}
export function elapsedMs(t: TimerState | undefined, now = Date.now()): number {
  if (!t || t.mode !== 'stopwatch') return 0
  return t.running ? now - (t.startedAt ?? now) : (t.pausedLeft ?? 0)
}

// ---- shared 250ms clock (only one interval for the whole app) ----
let now = Date.now()
const clockSubs = new Set<() => void>()
let iv: ReturnType<typeof setInterval> | undefined
function clockSub(f: () => void) {
  clockSubs.add(f)
  if (!iv) iv = setInterval(() => { now = Date.now(); clockSubs.forEach((g) => g()) }, 250)
  return () => { clockSubs.delete(f); if (!clockSubs.size && iv) { clearInterval(iv); iv = undefined } }
}
export const useNow = () => useSyncExternalStore(clockSub, () => now, () => now)
export const useTimer = (id: TimerId) => useSyncExternalStore(timers.subscribe, () => state[id], () => state[id])

// ---- alarm: Web Audio beep + vibration where supported ----
let ctx: AudioContext | undefined
export function unlockAudio() {
  try {
    const AC = (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)
    if (!ctx && AC) ctx = new AC()
    if (ctx?.state === 'suspended') void ctx.resume()
  } catch { /* ignore */ }
}
export function alarm(opts: { sound: boolean; vibrate: boolean }) {
  if (opts.sound && ctx) {
    const t0 = ctx.currentTime
    ;[0, 0.22, 0.44].forEach((d, i) => {
      const o = ctx!.createOscillator(), g = ctx!.createGain()
      o.type = 'square'; o.frequency.value = i === 2 ? 1320 : 880
      g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.25, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.18)
      o.connect(g).connect(ctx!.destination); o.start(t0 + d); o.stop(t0 + d + 0.2)
    })
  }
  if (opts.vibrate && isNative()) { void import('@capacitor/haptics').then(({ Haptics }) => Haptics.vibrate({ duration: 700 })).catch(() => {}) }
  else if (opts.vibrate && 'vibrate' in navigator) { try { navigator.vibrate([300, 120, 300]) } catch { /* ignore */ } }
}
