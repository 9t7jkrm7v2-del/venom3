import { useEffect, useMemo, useState } from 'react'
import { todayKey, addDays } from '../lib/dates'
import { totals, sum } from '../lib/calc'
import { toast } from '../components/ui'
import type { CheckIn, FoodLog, SetLog, WorkoutSession, BodyWeight, DayMeta, Cardio } from '../db/types'
import type { TraineeData } from './CheckInReport'
import { cloud } from './client'
import { traineeRecords, assignedContent, fetchOnboarding, checkinReplies, type OnboardingRow, type CheckinReply } from './sync'
import { traineePhotos, type CloudPhoto } from './photos'

/** Everything the coach can see about one trainee. */
export function useTrainee(id: string, on: boolean) {
  const [recs, setRecs] = useState<Awaited<ReturnType<typeof traineeRecords>> | null>(null)
  const [assigned, setAssigned] = useState<Awaited<ReturnType<typeof assignedContent>>>([])
  const [name, setName] = useState('')
  const [photos, setPhotos] = useState<CloudPhoto[] | null | undefined>(undefined)
  const [replies, setReplies] = useState<CheckinReply[] | null>(null)
  const [intake, setIntake] = useState<OnboardingRow | null | undefined>(undefined)
  useEffect(() => {
    if (!on || !id) return
    setRecs(null); setAssigned([]); setName(''); setPhotos(undefined); setReplies(null); setIntake(undefined)
    let live = true // moving to another trainee: a slow answer about the previous one is dropped
    const put = <T,>(f: (v: T) => void) => (v: T) => { if (live) f(v) }
    void (async () => {
      const sb = await cloud()
      const { data } = await sb.from('profiles').select('display_name').eq('id', id).maybeSingle(); put(setName)(data?.display_name ?? '')
      put(setRecs)(await traineeRecords(sb, id, ['weights', 'sessions', 'sets', 'foodLogs', 'days', 'checkins', 'cardio'], addDays(todayKey(), -120)))
      put(setAssigned)(await assignedContent(sb, id))
      put(setIntake)(await fetchOnboarding(sb, id).catch(() => undefined))
      put(setReplies)(await checkinReplies(sb, [id]))
      put(setPhotos)(await traineePhotos(sb, id).catch(() => null))
    })().catch((e) => { if (live) toast((e as Error).message, 'err') })
    return () => { live = false }
  }, [id, on])

  const d = useMemo(() => {
    const of = <T,>(tbl: string) => (recs ?? []).filter((r) => r.tbl === tbl).map((r) => r.data as unknown as T)
    const weights = of<BodyWeight>('weights').sort((a, b) => a.date.localeCompare(b.date))
    const sessions = of<WorkoutSession>('sessions').sort((a, b) => b.startedAt - a.startedAt)
    const sets = of<SetLog>('sets')
    const logs = of<FoodLog>('foodLogs')
    const days = of<DayMeta>('days')
    const checkins = of<CheckIn>('checkins').sort((a, b) => b.date.localeCompare(a.date))
    const food = Array.from({ length: 14 }, (_, i) => addDays(todayKey(), -i)).map((date) => ({ date, ...totals(logs.filter((l) => l.date === date).map((l) => l.item)), steps: days.find((x) => x.date === date)?.steps }))
    const wk = food.slice(0, 7).filter((f) => f.kcal)
    const avgKcal = wk.length ? Math.round((sum(wk.map((f) => f.kcal)) ?? 0) / wk.length) : undefined
    const report: TraineeData = { weights, sessions, sets, logs, days, cardio: of<Cardio>('cardio'), checkins }
    return { weights, sessions, sets, food, checkins, avgKcal, report }
  }, [recs])
  return {
    recs, d, assigned, setAssigned, name, photos, replies, intake,
    reloadPhotos: () => void cloud().then((sb) => traineePhotos(sb, id)).then(setPhotos).catch(() => setPhotos(null)),
    replyOf: (cid: string) => replies?.find((r) => r.checkin_id === cid),
    addReply: (r: CheckinReply) => setReplies([...(replies ?? []).filter((x) => x.checkin_id !== r.checkin_id), r]),
  }
}
