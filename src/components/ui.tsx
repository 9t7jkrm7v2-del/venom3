import { useEffect, useRef, useState, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../lib/i18n'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

type BtnVariant = 'primary' | 'ghost' | 'outline' | 'danger' | 'soft'
export function Button({ variant = 'primary', size = 'md', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const v = {
    primary: 'bg-gradient-to-b from-neon to-venom text-white glow hover:brightness-110',
    soft: 'bg-venom/15 text-neon border border-venom/30 hover:bg-venom/25',
    ghost: 'text-silver hover:bg-white/5',
    outline: 'border border-line text-silver hover:border-neon hover:text-white',
    danger: 'bg-bad/15 text-bad border border-bad/30 hover:bg-bad/25',
  }[variant]
  const s = { sm: 'px-3 py-1.5 text-sm rounded-lg', md: 'px-4 py-2.5 rounded-xl', lg: 'px-5 py-3.5 text-lg rounded-2xl', xl: 'px-6 py-5 text-xl rounded-2xl min-h-16' }[size]
  return <button type="button" {...p} className={cx('font-semibold transition active:scale-[.97] disabled:opacity-40 disabled:pointer-events-none select-none', v, s, className)} />
}

export function Card({ children, className, title, action, onClick }: { children?: ReactNode; className?: string; title?: ReactNode; action?: ReactNode; onClick?: () => void }) {
  return (
    <section onClick={onClick} className={cx('card p-4 animate-rise', onClick && 'cursor-pointer active:scale-[.99] transition', className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-xs font-bold tracking-[.18em] text-mute uppercase">{title}</h3>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function PageHeader({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <header className="px-4 pt-2 pb-3 flex items-end justify-between gap-3">
      <div>
        <h1 className="display text-2xl text-white">{title}</h1>
        {sub && <div className="text-sm text-mute mt-0.5">{sub}</div>}
      </div>
      {action}
    </header>
  )
}

export function Label({ children }: { children: ReactNode }) {
  return <span className="block text-xs text-mute mb-1">{children}</span>
}
export function Field({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return <label className={cx('block', className)}><Label>{label}</Label>{children}</label>
}

/** Number input that keeps "empty" as undefined (never silently 0). */
export function NumInput({ value, onChange, decimals = true, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: number | undefined; onChange: (v: number | undefined) => void; decimals?: boolean }) {
  const [s, setS] = useState(value === undefined ? '' : String(value))
  const last = useRef(value)
  useEffect(() => { if (value !== last.current) { setS(value === undefined ? '' : String(value)); last.current = value } }, [value])
  return (
    <input
      {...rest}
      inputMode={decimals ? 'decimal' : 'numeric'}
      className={cx('field num ltr text-center', className)}
      value={s}
      onChange={(e) => {
        const raw = e.target.value.replace(',', '.')
        if (raw !== '' && !/^-?\d*\.?\d*$/.test(raw)) return
        setS(raw)
        const n = raw === '' || raw === '-' || raw === '.' ? undefined : Number(raw)
        last.current = n
        onChange(n !== undefined && Number.isFinite(n) ? n : undefined)
      }}
    />
  )
}
export function TextInput({ value, onChange, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string | undefined; onChange: (v: string) => void }) {
  return <input {...rest} className={cx('field', className)} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
}
export function TextArea({ value, onChange, rows = 3, placeholder, className, dir }: { value: string | undefined; onChange: (v: string) => void; rows?: number; placeholder?: string; className?: string; dir?: string }) {
  return <textarea dir={dir} className={cx('field resize-y', className)} rows={rows} placeholder={placeholder} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
}
export function Select<T extends string>({ value, onChange, options, className }: { value: T | undefined; onChange: (v: T) => void; options: { value: T; label: string }[]; className?: string }) {
  return (
    <select className={cx('field', className)} value={value ?? ''} onChange={(e) => onChange(e.target.value as T)}>
      {value === undefined && <option value="">—</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-3 py-1.5 min-h-[44px] cursor-pointer">
      {label && <span className="text-sm">{label}</span>}
      <button type="button" role="switch" aria-checked={checked} aria-label={typeof label === "string" ? label : undefined} onClick={() => onChange(!checked)}
        className={cx('w-12 h-7 rounded-full relative transition shrink-0', checked ? 'bg-venom glow' : 'bg-line')}>
        <span className={cx('absolute top-1 size-5 rounded-full bg-white transition-all', checked ? 'start-6' : 'start-1')} />
      </button>
    </label>
  )
}
export function Chip({ active, children, onClick }: { active?: boolean; children: ReactNode; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className={cx('px-3 py-1.5 rounded-full text-sm border transition whitespace-nowrap', active ? 'bg-venom/25 border-neon text-white' : 'border-line text-mute hover:text-white')}>
      {children}
    </button>
  )
}
export function Rating({ value, onChange, max = 10 }: { value?: number; onChange: (v: number | undefined) => void; max?: number }) {
  return (
    <div className="flex gap-1 ltr flex-wrap">
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button key={n} type="button" onClick={() => onChange(value === n ? undefined : n)}
          className={cx('size-8 rounded-lg text-sm font-bold num transition', value !== undefined && n <= value ? 'bg-venom text-white' : 'bg-surface-2 text-mute')}>{n}</button>
      ))}
    </div>
  )
}

export function Ring({ value, max, size = 64, stroke = 6, children, color = '#A855F7' }: { value?: number; max?: number; size?: number; stroke?: number; children?: ReactNode; color?: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r
  const pct = value !== undefined && max ? Math.min(1, Math.max(0, value / max)) : 0
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#2A2238" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: 'stroke-dashoffset .6s ease', filter: `drop-shadow(0 0 4px ${color})` }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  )
}
export function Bar({ value, max, color = 'bg-neon' }: { value?: number; max?: number; color?: string }) {
  const pct = value !== undefined && max ? Math.min(100, (value / max) * 100) : 0
  return <div className="h-2 rounded-full bg-line overflow-hidden"><div className={cx('h-full rounded-full transition-all duration-500', color)} style={{ width: `${pct}%` }} /></div>
}

export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; wide?: boolean }) {
  const { dir } = useT()
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div dir={dir} className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className={cx('relative card w-full max-h-[92dvh] overflow-y-auto rounded-b-none sm:rounded-b-[1.25rem] p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] animate-rise', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
        <div className="flex items-center justify-between mb-3 sticky -top-4 bg-surface/95 backdrop-blur py-2 -mx-4 px-4 z-10">
          <h2 className="display text-xl">{title}</h2>
          <button onClick={onClose} className="size-9 rounded-full bg-surface-2 text-mute hover:text-white" aria-label="close">✕</button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="text-center text-mute py-8 px-4 text-sm space-y-3"><div>{children}</div>{action}</div>
}

// ---------- toast & confirm ----------
type ToastMsg = { id: number; text: string; kind: 'ok' | 'err' | 'info' }
let pushToast: (t: Omit<ToastMsg, 'id'>) => void = () => {}
export const toast = (text: string, kind: ToastMsg['kind'] = 'ok') => pushToast({ text, kind })
export function Toaster() {
  const [list, setList] = useState<ToastMsg[]>([])
  useEffect(() => {
    pushToast = (t) => { const id = Date.now() + Math.random(); setList((l) => [...l, { ...t, id }]); setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 3200) }
  }, [])
  return createPortal(
    <div className="fixed top-[max(env(safe-area-inset-top),1rem)] inset-x-0 z-[70] flex flex-col items-center gap-2 pointer-events-none px-4">
      {list.map((t) => (
        <div key={t.id} className={cx('card px-4 py-2.5 text-sm animate-pop pointer-events-auto', t.kind === 'err' && 'border-bad text-bad', t.kind === 'ok' && 'border-venom')}>{t.text}</div>
      ))}
    </div>, document.body)
}

/** Confirmation dialog used before every destructive action */
let openConfirm: (q: { text: string; ok: string; danger?: boolean; resolve: (b: boolean) => void }) => void = () => {}
export const confirmAsk = (text: string, ok = 'אישור', danger = true) => new Promise<boolean>((resolve) => openConfirm({ text, ok, danger, resolve }))
export function ConfirmHost() {
  const { t } = useT()
  const [q, setQ] = useState<null | { text: string; ok: string; danger?: boolean; resolve: (b: boolean) => void }>(null)
  useEffect(() => { openConfirm = setQ }, [])
  if (!q) return null
  const done = (b: boolean) => { q.resolve(b); setQ(null) }
  return (
    <Sheet open onClose={() => done(false)} title={t('אישור פעולה', 'Confirm')}>
      <p className="mb-4 text-silver whitespace-pre-line">{q.text}</p>
      <div className="flex gap-2">
        <Button variant={q.danger ? 'danger' : 'primary'} className="flex-1" onClick={() => done(true)}>{q.ok}</Button>
        <Button variant="outline" className="flex-1" onClick={() => done(false)}>{t('ביטול', 'Cancel')}</Button>
      </div>
    </Sheet>
  )
}

export function Stat({ label, value, unit, sub }: { label: ReactNode; value: ReactNode; unit?: string; sub?: ReactNode }) {
  return (
    <div>
      <div className="text-xs text-mute">{label}</div>
      <div className="text-2xl font-bold num ltr inline-block">{value ?? '—'}{unit && <span className="text-sm text-mute ms-1">{unit}</span>}</div>
      {sub && <div className="text-xs text-mute">{sub}</div>}
    </div>
  )
}
export const fmt = (v: number | undefined, d = 0) => (v === undefined || !Number.isFinite(v) ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 }))
