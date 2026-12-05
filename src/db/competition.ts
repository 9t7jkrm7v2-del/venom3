import type { Competition, Phase } from './types'
export function currentPhase(comps: Competition[], date: string): { comp: Competition; phase: Phase } | undefined {
  for (const c of comps.filter((c) => !c.archived)) {
    const p = c.phases.find((p) => p.start <= date && p.end >= date)
    if (p) return { comp: c, phase: p }
  }
  return undefined
}
export function nextCompetition(comps: Competition[], date: string): Competition | undefined {
  return comps.filter((c) => !c.archived && c.date && c.date >= date).sort((a, b) => a.date!.localeCompare(b.date!))[0]
}
