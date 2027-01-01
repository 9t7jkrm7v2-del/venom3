import { useIsTrainee, LOCKED_TABLES } from '../../db/role'
import { accessState } from '../../lib/access'
import { useSettings } from '../../db/settings'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, TABLE_NAMES, type TableName } from '../../db/db'
import { useT } from '../../lib/i18n'
import { todayKey } from '../../lib/dates'
import { exportAll, importBackup, validateBackup, tableToCSV, setsCSV, download, type Backup } from '../../lib/backup'
import { PageHeader, Card, Button, Toggle, Select, confirmAsk, toast } from '../../components/ui'

export default function BackupPage() {
  const { t } = useT()
  const trainee = useIsTrainee()
  const locked = accessState(useSettings()).locked
  const [photos, setPhotos] = useState(true)
  const [table, setTable] = useState<TableName>('weights')
  const [pending, setPending] = useState<Backup | null>(null)
  const [busy, setBusy] = useState(false)
  const counts = useLiveQuery(async () => Object.fromEntries(await Promise.all(TABLE_NAMES.map(async (n) => [n, await db.table(n).count()] as const))), []) ?? {}
  const persisted = useLiveQuery(async () => (navigator.storage?.persisted ? navigator.storage.persisted() : undefined), [])
  const est = useLiveQuery(async () => (navigator.storage?.estimate ? navigator.storage.estimate() : undefined), [])
  const lastBackup = localStorage.getItem('venom.lastBackup')
  return (
    <div>
      <PageHeader title={t('גיבוי וייצוא', 'Backup & export')} />
      <div className="px-4 space-y-3 desk-2">
        <Card title={t('גיבוי מלא (JSON)', 'Full backup (JSON)')}>
          <p className="text-sm text-silver mb-2">{t('קובץ אחד עם כל הנתונים. שמור אותו ב-iCloud Drive / Files. מומלץ פעם בשבוע.', 'One file with everything. Save it to iCloud Drive / Files. Weekly is recommended.')}</p>
          <Toggle checked={photos} onChange={setPhotos} label={t('כולל תמונות (קובץ גדול יותר)', 'Include photos (bigger file)')} />
          <Button className="w-full mt-2" disabled={busy} onClick={async () => { setBusy(true); const b = await exportAll({ includePhotos: photos }); download(`venom3-backup-${todayKey()}.json`, JSON.stringify(b)); localStorage.setItem('venom.lastBackup', todayKey()); setBusy(false) }}>💾 {t('הורד גיבוי', 'Download backup')}</Button>
          <div className="text-xs text-mute mt-2">{t('גיבוי אחרון', 'Last backup')}: {lastBackup ?? t('אף פעם', 'never')}</div>
        </Card>
        {!trainee && <Card title={t('שחזור מגיבוי', 'Restore')}>
          <label className="block text-center border border-line rounded-xl py-3 cursor-pointer">📂 {t('בחר קובץ גיבוי', 'Choose backup file')}
            <input type="file" accept="application/json,.json" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return
              try { const data = JSON.parse(await f.text()); const v = validateBackup(data); if (!v.ok) { toast(v.errors.slice(0, 3).join(' · '), 'err'); return } setPending(data) }
              catch { toast(t('הקובץ אינו JSON תקין', 'Invalid JSON file'), 'err') }
              e.target.value = ''
            }} /></label>
          {pending && <div className="mt-3 space-y-2">
            <div className="text-sm">{t('גיבוי מתאריך', 'Backup from')} <b className="num">{pending.exportedAt.slice(0, 10)}</b></div>
            <div className="text-xs text-mute num">{Object.entries(validateBackup(pending).counts).filter(([, c]) => c).map(([n, c]) => `${n}: ${c}`).join(' · ')}</div>
            <Button className="w-full" onClick={async () => { setBusy(true); try { const r = await importBackup(pending, 'merge'); toast(`${t('נוספו', 'Added')} ${r.added}, ${t('דולגו כפילויות', 'duplicates skipped')} ${r.skipped}`) } catch (er) { toast((er as Error).message, 'err') } setPending(null); setBusy(false) }}>{t('מזג (מוסיף רק מה שחסר, בלי כפילויות)', 'Merge (adds only missing, no duplicates)')}</Button>
            <Button variant="danger" className="w-full" onClick={async () => {
              if (!(await confirmAsk(t('שחזור מלא ימחק את כל הנתונים הנוכחיים במכשיר ויחליף אותם בגיבוי. לא ניתן לבטל. מומלץ להוריד קודם גיבוי של המצב הנוכחי. להמשיך?', 'Full restore DELETES all current data and replaces it with the backup. Cannot be undone. Continue?'), t('מחק ושחזר', 'Wipe & restore')))) return
              setBusy(true); try { const r = await importBackup(pending, 'replace'); toast(`${t('שוחזרו', 'Restored')} ${r.added}`) } catch (er) { toast((er as Error).message, 'err') } setPending(null); setBusy(false)
            }}>{t('שחזור מלא (מחליף הכול)', 'Full restore (replace all)')}</Button>
          </div>}
        </Card>}
        <Card title={t('ייצוא CSV (לאקסל)', 'CSV export (Excel)')}>
          <Button variant="soft" className="w-full" onClick={async () => download(`venom3-sets-${todayKey()}.csv`, await setsCSV(), 'text/csv')}>{t('כל הסטים באימונים', 'All workout sets')}</Button>
          <div className="flex gap-2 mt-2">
            <Select value={table} onChange={setTable} options={TABLE_NAMES.filter((n) => n !== 'photos' && n !== 'settings' && !(locked && (LOCKED_TABLES as readonly string[]).includes(n))).map((n) => ({ value: n, label: `${n} (${counts[n] ?? 0})` }))} />
            <Button variant="soft" onClick={async () => download(`venom3-${table}-${todayKey()}.csv`, await tableToCSV(table), 'text/csv')}>CSV</Button>
          </div>
        </Card>
        <Card title={t('אחסון', 'Storage')}>
          <div className="text-sm space-y-1">
            <div>{t('אחסון קבוע', 'Persistent storage')}: {persisted === true ? '✓' : persisted === false ? t('לא אושר — גבה באופן קבוע', 'not granted — back up regularly') : '—'}</div>
            {est?.usage !== undefined && <div className="num">{t('בשימוש', 'Used')}: {(est.usage / 1048576).toFixed(1)} MB</div>}
            <div className="text-xs text-mute num">{Object.entries(counts).filter(([, c]) => c).map(([n, c]) => `${n}: ${c}`).join(' · ') || t('אין נתונים עדיין', 'No data yet')}</div>
          </div>
          <p className="text-xs text-mute mt-2">{t('ב-iPhone, נתונים של אפליקציה שמותקנת במסך הבית נשמרים בנפרד מ-Safari. אם תמחק את האפליקציה ממסך הבית — הנתונים יימחקו. לכן חשוב לגבות.', 'On iPhone, Home Screen app data is separate from Safari. Deleting the app deletes its data — back up.')}</p>
        </Card>
      </div>
    </div>
  )
}
