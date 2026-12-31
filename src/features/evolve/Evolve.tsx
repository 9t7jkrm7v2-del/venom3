import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { useSettings } from '../../db/settings'
import { useT } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { todayKey, addDays } from '../../lib/dates'
import { mean, isNum } from '../../lib/calc'
import { PageHeader, Chip, Button, fmt, cx } from '../../components/ui'
import { Avatar } from '../../components/Avatar'
import { Icon } from '../../components/Icons'
import { WeightTab } from './WeightTab'
import { MeasureTab } from './MeasureTab'
import { PhotosTab } from './PhotosTab'

export default function Evolve() {
  const { t } = useT()
  const nav = useNavigate()
  const s = useSettings()
  const unit = useUnit()
  const today = todayKey()
  const [tab, setTab] = useState<'weight' | 'measure' | 'photos'>('weight')
  const d = useLiveQuery(async () => {
    const [weights, lastM] = await Promise.all([db.weights.orderBy('date').toArray(), db.measurements.orderBy('date').last()])
    return { weights, lastM }
  }, [])
  const weights = d?.weights ?? []
  const cur = weights.at(-1)?.kg
  const thisW = mean(weights.filter((w) => w.date > addDays(today, -7)).map((w) => w.kg))
  const prevW = mean(weights.filter((w) => w.date > addDays(today, -14) && w.date <= addDays(today, -7)).map((w) => w.kg))
  const weekly = isNum(thisW) && isNum(prevW) ? thisW - prevW : undefined
  const start = s.profile.startWeightKg ?? weights[0]?.kg
  const total = isNum(cur) && isNum(start) ? cur - start : undefined
  const bf = d?.lastM ? (d.lastM.bfMethod === 'manual' ? d.lastM.bfManual : d.lastM.bfJP7 ?? d.lastM.bfManual) : undefined
  const sign = (v?: number) => (v === undefined ? '—' : `${v > 0 ? '+' : ''}${fmt(unit.show(v), 1)}`)

  return (
    <div>
      <PageHeader title={t('גוף', 'Body')} action={<Button size="sm" variant="soft" onClick={() => nav('/evolve/analytics')}><Icon name="chart" className="size-4 inline" /> Analytics</Button>} />
      <div className="px-4 pb-3">
        <section className="card p-4 flex items-center gap-4">
          <button onClick={() => nav('/profile')} aria-label={t('פרופיל', 'Profile')}><Avatar size={76} /></button>
          <div className="flex-1 grid grid-cols-2 lg:grid-cols-5 gap-x-3 gap-y-3">
            {([
              [t('משקל נוכחי', 'Current'), fmt(unit.show(cur), 1), isNum(cur) ? unit.label : '', true],
              [t('משקל יעד', 'Target'), fmt(unit.show(s.profile.targetWeightKg), 1), isNum(s.profile.targetWeightKg) ? unit.label : '', false],
              [t('שינוי שבועי', 'Weekly change'), sign(weekly), weekly !== undefined ? unit.label : '', false],
              [t('שינוי מההתחלה', 'Since start'), sign(total), total !== undefined ? unit.label : '', false],
              [t('% שומן אחרון', 'Last BF %'), fmt(bf, 1), isNum(bf) ? '%' : '', false],
            ] as [string, string, string, boolean][]).map(([label, v, u, big]) => (
              <div key={label} className="min-w-0">
                <div className="text-[11px] text-mute">{label}</div>
                <div className={cx('num ltr inline-block whitespace-nowrap', big ? 'text-2xl font-black' : 'text-lg font-bold', v === '—' && 'text-mute')}>{v}{u && <span className="text-xs text-mute ms-1">{u}</span>}</div>
              </div>))}
          </div>
        </section>
      </div>
      <div className="px-4 flex gap-2 pb-3 overflow-x-auto">
        <Chip active={tab === 'weight'} onClick={() => setTab('weight')}>{t('משקל', 'Weight')}</Chip>
        <Chip active={tab === 'measure'} onClick={() => setTab('measure')}>{t('היקפים והרכב גוף', 'Measurements')}</Chip>
        <Chip active={tab === 'photos'} onClick={() => setTab('photos')}>{t('תמונות והשוואה', 'Photos & compare')}</Chip>
      </div>
      <div className="px-4 space-y-3">
        {tab === 'weight' && <div className="space-y-3 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:gap-4 lg:space-y-0 lg:items-start"><WeightTab /></div>}
        {tab === 'measure' && <div className="space-y-3 desk-2"><MeasureTab /></div>}
        {tab === 'photos' && <PhotosTab />}
      </div>
    </div>
  )
}
