import { useEffect, useRef } from 'react'
import { HashRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { bindUI } from './components/ui.jsx'
import { ACCENTS } from './lib/format.js'
import { setLang, useLang, t } from './lib/i18n.js'
import { setNav } from './lib/nav.js'
import { useWakeLock } from './lib/wakelock.js'
import { MOBILE } from './lib/mobile.js'
import { startFlow } from './sheets.jsx'
import Icon from './components/Icon.jsx'
import TabBar from './components/TabBar.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import Modals from './components/Modals.jsx'
import Toast from './components/Toast.jsx'
import RestTimer from './components/RestTimer.jsx'
import Login from './views/Login.jsx'
import Home from './views/Home.jsx'
import Plan from './views/Plan.jsx'
import RoutineEdit from './views/RoutineEdit.jsx'
import Workout from './views/Workout.jsx'
import Stats from './views/Stats.jsx'
import History from './views/History.jsx'
import Library from './views/Library.jsx'
import Settings from './views/Settings.jsx'
import Admin from './views/Admin.jsx'

bindUI(useUI)   // lets the shared controls open sheets without importing the store at module scope

function applyPrefs(theme, accent) {
  const de = document.documentElement
  const isLight = theme === 'light'
  de.dataset.theme = isLight ? 'light' : 'dark'
  de.classList.toggle('dark', !isLight)
  de.dataset.accent = ACCENTS[accent] ? accent : 'lime'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.content = isLight ? '#edf0f7' : '#050609'
}

function Shell() {
  const navigate = useNavigate()
  const loc = useLocation()
  const { S, user, ready } = useStore()
  const isGuest = useStore(s => s.isGuest())
  const langV = useLang()   // re-renders the whole shell when the language (pack) changes
  useEffect(() => { setNav(navigate) }, [navigate])
  useEffect(() => { applyPrefs(S.theme, S.accent) }, [S.theme, S.accent])
  useEffect(() => { setLang(S.lang || 'en') }, [S.lang])
  useEffect(() => { document.documentElement.lang = S.lang || 'en' }, [langV, S.lang])
  // every tab/route change starts at the top of the page
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  // bound to the workout, not to the route — checking Stats mid-session keeps the screen on
  useWakeLock(!!S.active && S.keepAwake !== false)

  const locRef = useRef(loc)
  useEffect(() => { locRef.current = loc }, [loc])

  // Android hardware back button handling with proper reverse UX
  useEffect(() => {
    if (!MOBILE) return
    let lastBackPress = 0
    let handle = null

    const initBack = async () => {
      try {
        const { App } = await import('@capacitor/app')
        handle = await App.addListener('backButton', () => {
          const ui = useUI.getState()
          // 1. If any sheet/modal is open, dismiss top sheet
          if (ui.sheets && ui.sheets.length > 0) {
            const topSheet = ui.sheets[ui.sheets.length - 1]
            if (!topSheet.locked) {
              ui.closeSheet(topSheet.id)
              return
            }
          }

          const currentPath = locRef.current?.pathname || window.location.hash.replace('#', '')
          // 2. If inside a subpage or routine edit, reverse navigate
          if (currentPath !== '/home' && currentPath !== '/' && currentPath !== '') {
            if (currentPath.startsWith('/plan/r/')) {
              navigate('/plan')
            } else if (currentPath === '/workout') {
              navigate('/home')
            } else {
              navigate('/home')
            }
            return
          }

          // 3. On root /home: Confirm double tap to exit app
          const now = Date.now()
          if (now - lastBackPress < 2000) {
            App.exitApp()
          } else {
            lastBackPress = now
            ui.toast(t('Press back again to exit'))
          }
        })
      } catch (e) {}
    }
    initBack()

    return () => {
      if (handle && typeof handle.remove === 'function') handle.remove()
    }
  }, [navigate])

  // Resume / foreground sync: reload state when app returns from background (e.g. after widget interactions)
  useEffect(() => {
    if (!MOBILE) return
    let appHandle = null

    const syncFromDisk = async () => {
      try {
        const { nativeLoad } = await import('./lib/mobile.js')
        const saved = await nativeLoad()
        if (saved) {
          const curr = useStore.getState().S
          if ((saved._ts || 0) > (curr?._ts || 0) || JSON.stringify(saved.active) !== JSON.stringify(curr?.active)) {
            useStore.getState().replaceState(saved, false)
          }
        }
      } catch (e) {}
    }

    const initAppListener = async () => {
      try {
        const { App } = await import('@capacitor/app')
        appHandle = await App.addListener('appStateChange', ({ isActive }) => {
          if (isActive) syncFromDisk()
        })
      } catch (e) {}
    }
    initAppListener()

    const onVis = () => {
      if (document.visibilityState === 'visible') syncFromDisk()
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', onVis)

    return () => {
      if (appHandle && typeof appHandle.remove === 'function') appHandle.remove()
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('focus', onVis)
    }
  }, [])

  const authed = user || isGuest
  if (!ready && !authed) return (
    <div id="app">
      <div style={{ paddingTop: '44vh', display: 'flex', justifyContent: 'center', fontSize: 34, color: 'var(--label-3)' }}>
        <Icon name="dumbbell" />
      </div>
    </div>
  )

  return (
    <>
      <div className="glass-backdrop" aria-hidden="true">
        <div className="glass-backdrop-glow" />
      </div>
      {/* keyed on the route: a view that throws is contained, and switching tabs
          re-mounts the boundary, so the tab bar is always a way out */}
      <div
        id="app"
        className="vfade"
        key={loc.pathname}
        onContextMenu={e => {
          if (!e.target?.closest?.('input, textarea')) e.preventDefault()
        }}
      >
        <ErrorBoundary>
          {!authed ? <Login /> : (
            <Routes>
              <Route path="/home" element={<Home />} />
              <Route path="/plan" element={<Plan />} />
              <Route path="/plan/r/:id" element={<RoutineEdit />} />
              <Route path="/workout" element={<Workout />} />
              <Route path="/stats" element={<Stats />} />
              <Route path="/history" element={<History />} />
              <Route path="/library" element={<Library />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/admin" element={user?.admin ? <Admin /> : <Navigate to="/home" replace />} />
              <Route path="*" element={<Navigate to="/home" replace />} />
            </Routes>
          )}
        </ErrorBoundary>
      </div>
      <TabBar onStart={startFlow} />
      <RestTimer />
      <Modals />
      <Toast />
    </>
  )
}

export default function App() {
  const boot = useStore(s => s.boot)
  useEffect(() => { boot() }, [boot])
  return <HashRouter><Shell /></HashRouter>
}
