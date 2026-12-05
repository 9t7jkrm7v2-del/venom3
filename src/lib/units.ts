import { useSettings } from '../db/settings'
import { kgToLb, lbToKg, round } from './calc'

export function useUnit() {
  const s = useSettings()
  const u = s.unit
  return {
    u,
    label: u === 'kg' ? 'kg' : 'lb',
    /** kg -> display unit */
    show: (kg?: number, d = 1) => (kg === undefined ? undefined : round(u === 'kg' ? kg : kgToLb(kg), d)),
    /** display unit -> kg */
    toKg: (v?: number) => (v === undefined ? undefined : u === 'kg' ? v : lbToKg(v)),
  }
}
