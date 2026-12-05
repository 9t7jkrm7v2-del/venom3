import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar, Legend } from 'recharts'
import { shortDate } from '../lib/dates'

const axis = { stroke: '#5f5a6c', fontSize: 11, tickLine: false, axisLine: false }
const tip = { contentStyle: { background: '#14111C', border: '1px solid #2A2238', borderRadius: 12, direction: 'ltr' as const }, labelStyle: { color: '#C9C6D3' } }
export const SERIES = ['#A855F7', '#38BDF8', '#F59E0B', '#34D399', '#F472B6', '#E5E7EB']

/** Missing values are left as gaps — never drawn as zero. */
export function TrendChart<T extends { date: string }>({ data, lines, height = 220 }: { data: T[]; lines: { key: string; name: string; color?: string; dashed?: boolean }[]; height?: number }) {
  return (
    <div className="ltr" style={{ height }}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="#1f1a2b" vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} {...axis} minTickGap={20} />
          <YAxis {...axis} domain={['auto', 'auto']} />
          <Tooltip {...tip} labelFormatter={(l) => String(l)} />
          {lines.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
          {lines.map((l, i) => (
            <Line key={l.key} type="monotone" dataKey={l.key as string} name={l.name} stroke={l.color ?? SERIES[i]} strokeWidth={2.2} dot={{ r: 2.5 }} connectNulls={false} strokeDasharray={l.dashed ? '5 4' : undefined} isAnimationActive />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
export function Bars<T extends object>({ data, xKey, bars, height = 220, xFormat }: { data: T[]; xKey: string; bars: { key: string; name: string; color?: string }[]; height?: number; xFormat?: (v: string) => string }) {
  return (
    <div className="ltr" style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data as Record<string, unknown>[]} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="#1f1a2b" vertical={false} />
          <XAxis dataKey={xKey as string} {...axis} tickFormatter={xFormat} interval={0} angle={data.length > 6 ? -35 : 0} textAnchor={data.length > 6 ? 'end' : 'middle'} height={data.length > 6 ? 50 : 30} />
          <YAxis {...axis} />
          <Tooltip {...tip} cursor={{ fill: '#a855f711' }} />
          {bars.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
          {bars.map((b, i) => <Bar key={b.key} dataKey={b.key as string} name={b.name} fill={b.color ?? SERIES[i]} radius={[6, 6, 0, 0]} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
