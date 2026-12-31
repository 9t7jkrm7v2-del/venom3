import { useNavigate } from 'react-router-dom'
import { useT } from '../../lib/i18n'
import { PageHeader } from '../../components/ui'
import { Icon } from '../../components/Icons'
import { useTools } from './tools'

/** All tools in one place (reachable from Home and Profile). */
export default function Tools() {
  const { t } = useT()
  const nav = useNavigate()
  const tools = useTools()
  return (
    <div>
      <PageHeader title={t('כלים', 'Tools')} />
      <div className="px-4 grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
        {tools.map((x) => (
          <button key={x.to} onClick={() => nav(x.to)} className="card p-4 text-start min-h-[88px] active:scale-[.98] transition">
            <Icon name={x.icon} className="size-6 text-neon" />
            <div className="font-bold mt-2">{x.title}</div>
            <div className="text-xs text-mute">{x.sub}</div>
          </button>
        ))}
      </div>
    </div>
  )
}
