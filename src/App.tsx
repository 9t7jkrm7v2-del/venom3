import { useEffect, useState, lazy, Suspense } from 'react'
import { HashRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { LangCtx, useT } from './lib/i18n'
import { useSettings } from './db/settings'
import { db } from './db/db'
import { Toaster, ConfirmHost } from './components/ui'
import { TopBar, Dock, SideNav } from './components/Shell'
import { Splash } from './components/Splash'
import { TimerWatcher, MiniRestTimer } from './features/timers/TimerWidgets'
import { UpdatePrompt } from './components/UpdatePrompt'
import { InstallGate } from './components/InstallGate'
import { LockScreen } from './components/LockScreen'
import { Background } from './components/Background'
import Home from './features/home/Home'
import { useIsTrainee } from './db/role'
import { useDesktop } from './lib/useDesktop'
import { useCloudSync } from './cloud/useCloud'

import { AuthGate } from './cloud/AuthGate'
import { Onboarding } from './cloud/Onboarding'
function CoachOnly({ children, to }: { children: React.ReactNode; to: string }) {
  return useIsTrainee() ? <Navigate to={to} replace /> : <>{children}</>
}

const Train = lazy(() => import('./features/training/Train'))
const ProgramEditor = lazy(() => import('./features/training/ProgramEditor'))
const LiveWorkout = lazy(() => import('./features/training/LiveWorkout'))
const ExerciseProgress = lazy(() => import('./features/training/ExerciseProgress'))
const SessionView = lazy(() => import('./features/training/SessionView'))
const Fuel = lazy(() => import('./features/nutrition/Fuel'))
const MenuEditor = lazy(() => import('./features/nutrition/MenuEditor'))
const Body = lazy(() => import('./features/evolve/Evolve'))
const Profile = lazy(() => import('./features/profile/Profile'))
const Timers = lazy(() => import('./features/timers/TimersPage'))
const RecoveryPage = lazy(() => import('./features/recovery/RecoveryPage'))
const CardioPage = lazy(() => import('./features/cardio/CardioPage'))
const Supplements = lazy(() => import('./features/supplements/Supplements'))
const CheckInPage = lazy(() => import('./features/checkin/CheckInPage'))
const RoadToPro = lazy(() => import('./features/competitions/RoadToPro'))
const CalendarPage = lazy(() => import('./features/calendar/CalendarPage'))
const ImportPage = lazy(() => import('./features/io/ImportPage'))
const BackupPage = lazy(() => import('./features/io/BackupPage'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))
const TasksPage = lazy(() => import('./features/more/TasksPage'))
const Tools = lazy(() => import('./features/more/More'))
const Analytics = lazy(() => import('./features/evolve/Analytics'))
const CoachPage = lazy(() => import('./cloud/CoachPage').then((m) => ({ default: m.CoachPage })))
const Legal = lazy(() => import('./features/legal/Legal'))
const MessagesPage = lazy(() => import('./cloud/Chat'))
const JoinPage = lazy(() => import('./cloud/JoinPage'))
const TraineePage = lazy(() => import('./cloud/CoachPage').then((m) => ({ default: m.TraineePage })))

const desk = () => import('./cloud/CoachDesk')
const CoachBoard = lazy(() => desk().then((m) => ({ default: m.CoachBoard })))
const CoachCheckins = lazy(() => desk().then((m) => ({ default: m.CoachCheckins })))
const CoachMessages = lazy(() => desk().then((m) => ({ default: m.CoachMessages })))
/** Coach screens made for a computer; on a phone the same work happens in CoachPage. */
function Wide({ desktop, phone }: { desktop: React.ReactNode; phone: React.ReactNode }) {
  return <>{useDesktop() ? desktop : phone}</>
}

/** Every page opens at the top (otherwise the scroll position of the previous page carries over). */
function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

function ActiveWorkoutBanner() {
  const { t } = useT()
  const loc = useLocation(); const nav = useNavigate()
  const active = useLiveQuery(() => db.sessions.where('status').equals('active').first(), [])
  if (!active || loc.pathname.startsWith('/train/live')) return null
  return (<>
    <div className="h-16" aria-hidden />
    <button onClick={() => nav('/train/live')} className="no-print fixed bottom-[calc(env(safe-area-inset-bottom)+4.6rem)] inset-x-3 z-30 card glow py-2.5 px-4 flex justify-between items-center text-sm max-w-3xl mx-auto lg:bottom-4 lg:start-[calc(15.5rem+1.5rem)] lg:end-6">
      <span>⚡ {t('אימון פעיל', 'Active workout')}: <b>{active.name}</b></span><span className="text-neon">{t('חזרה ←', 'Resume →')}</span>
    </button>
  </>)
}

export default function App() {
  const s = useSettings()
  useCloudSync()
  const [splash, setSplash] = useState(() => {
    const fresh = !sessionStorage.getItem('venom.splash') && !location.hash.startsWith('#/join/')
    // A fresh launch always opens on the cover page (iOS may restore the last screen otherwise).
    if (fresh && location.hash && location.hash !== '#/' && !location.hash.startsWith('#/train/live') && !location.hash.startsWith('#/join/')) history.replaceState(null, '', location.pathname + location.search + '#/')
    return fresh
  })
  useEffect(() => {
    document.documentElement.lang = s.lang
    document.documentElement.dir = s.lang === 'he' ? 'rtl' : 'ltr'
  }, [s.lang])
  useEffect(() => { if (splash) { const t = setTimeout(() => { setSplash(false); sessionStorage.setItem('venom.splash', '1') }, 2200); return () => clearTimeout(t) } }, [splash])

  return (
    <LangCtx.Provider value={s.lang}>
      <HashRouter>
        <div className="symbiote-bg min-h-full" dir={s.lang === 'he' ? 'rtl' : 'ltr'}>
          <ScrollTop />
          <Background />
          <SideNav />
          <div className="lg:ps-62 print:ps-0">
          <TopBar />
          <main className="relative z-10 max-w-3xl mx-auto pb-safe lg:max-w-[2100px] lg:px-4 lg:pt-2">
            <Suspense fallback={<div className="p-10 text-center text-mute">…</div>}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/train" element={<Train />} />
                <Route path="/train/program/:id" element={<CoachOnly to="/train"><ProgramEditor /></CoachOnly>} />
                <Route path="/train/live" element={<LiveWorkout />} />
                <Route path="/train/exercise/:key" element={<ExerciseProgress />} />
                <Route path="/train/session/:id" element={<SessionView />} />
                <Route path="/fuel" element={<Fuel />} />
                <Route path="/fuel/menu/:id" element={<CoachOnly to="/fuel"><MenuEditor /></CoachOnly>} />
                <Route path="/body" element={<Body />} />
                <Route path="/evolve" element={<Navigate to="/body" replace />} />
                <Route path="/supplements" element={<Supplements />} />
                <Route path="/schedule" element={<CalendarPage />} />
                <Route path="/profile" element={<Profile />} />
                <Route path="/evolve/analytics" element={<Analytics />} />
                <Route path="/more" element={<Navigate to="/tools" replace />} />
                <Route path="/tools" element={<Tools />} />
                <Route path="/more/timers" element={<Timers />} />
                <Route path="/more/recovery" element={<RecoveryPage />} />
                <Route path="/more/cardio" element={<CardioPage />} />
                <Route path="/more/supplements" element={<Navigate to="/supplements" replace />} />
                <Route path="/more/checkin" element={<CheckInPage />} />
                <Route path="/messages" element={<MessagesPage />} />
                <Route path="/more/pro" element={<RoadToPro />} />
                <Route path="/more/calendar" element={<Navigate to="/schedule" replace />} />
                <Route path="/more/import" element={<CoachOnly to="/profile"><ImportPage /></CoachOnly>} />
                <Route path="/more/backup" element={<BackupPage />} />
                <Route path="/more/settings" element={<SettingsPage />} />
                <Route path="/more/tasks" element={<TasksPage />} />
                <Route path="/coach" element={<CoachOnly to="/"><Wide desktop={<CoachBoard />} phone={<CoachPage />} /></CoachOnly>} />
                <Route path="/coach/checkins" element={<CoachOnly to="/"><Wide desktop={<CoachCheckins />} phone={<Navigate to="/coach" replace />} /></CoachOnly>} />
                <Route path="/coach/messages" element={<CoachOnly to="/"><Wide desktop={<CoachMessages />} phone={<Navigate to="/coach" replace />} /></CoachOnly>} />
                <Route path="/coach/:id" element={<CoachOnly to="/"><TraineePage /></CoachOnly>} />
                <Route path="/join/:token" element={<JoinPage />} />
                <Route path="/legal/:which" element={<Legal />} />
                <Route path="*" element={<Home />} />
              </Routes>
            </Suspense>
          </main>
          </div>
          <ActiveWorkoutBanner />
          <MiniRestTimer />
          <Dock />
          <TimerWatcher />
          <UpdatePrompt />
          <InstallGate />
          <LockScreen />
          <AuthGate />
          <Onboarding />
          <Toaster />
          <ConfirmHost />
          {splash && <Splash onDone={() => { setSplash(false); sessionStorage.setItem('venom.splash', '1') }} />}
        </div>
      </HashRouter>
    </LangCtx.Provider>
  )
}
