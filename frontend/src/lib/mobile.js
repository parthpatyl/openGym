// Mobile build (VITE_MOBILE=1) — the standalone app-store version (Capacitor native shell).
//
// There is no backend: nothing to sign in to, everything lives on the phone. Unlike guest
// mode in a browser, this is the user's only copy of their training log, so it can't depend
// on WebView localStorage alone (iOS evicts that under storage pressure). Every persist()
// therefore also lands in a JSON file in the app's private data directory, and boot()
// restores from it. The workout reminder uses native local notifications scheduled per
// planned weekday — no server involved, unlike Web Push in the self-hosted version.
//
// Like the demo build, MOBILE is replaced at build time, so all of this folds away in
// web bundles; the Capacitor plugins are only ever imported behind it.
import { t } from './i18n.js'
import { registerPlugin } from '@capacitor/core'
import { ACCENTS } from './format.js'

export const MOBILE = import.meta.env.VITE_MOBILE === '1' || (typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.())

export const RestTimerNative = MOBILE ? registerPlugin('RestTimerNative') : null
export const WorkoutWidgetNative = MOBILE ? registerPlugin('WorkoutWidgetNative') : null
export const NativeStorageAccess = MOBILE ? registerPlugin('NativeStorageAccess') : null

export function toTitleCase(str) {
  if (!str) return ''
  return str
    .toLowerCase()
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

const FILE = 'opengym-state.json'

export async function nativeLoad() {
  try {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
    const r = await Filesystem.readFile({ path: FILE, directory: Directory.Data, encoding: Encoding.UTF8 })
    return JSON.parse(r.data)
  } catch (e) { return null }   // first launch, or unreadable — localStorage copy takes over
}

export async function updateWidgetNative() {
  if (!MOBILE || !WorkoutWidgetNative) return
  try {
    await WorkoutWidgetNative.updateWidget()
  } catch (e) { /* ignore */ }
}

let isSaving = false
let queuedState = null

export async function nativeSave(state) {
  if (!MOBILE) return
  if (isSaving) {
    queuedState = state
    return
  }
  isSaving = true
  try {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
    await Filesystem.writeFile({ path: FILE, directory: Directory.Data, data: JSON.stringify(state), encoding: Encoding.UTF8 })
    updateWidgetNative()
  } catch (e) { /* keep the localStorage copy */ }
  finally {
    isSaving = false
    if (queuedState) {
      const next = queuedState
      queuedState = null
      nativeSave(next)
    }
  }
}

// (Re)schedule the workout-day reminder: one repeating notification per weekday that has a
// routine in the weekly plan. Cheap enough to run after any state change — the plan or the
// reminder time may just have been edited. `interactive` gates the OS permission prompt to
// the Settings toggle; a background resync never pops a dialog.
export async function syncReminder(S, interactive = false) {
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    await LocalNotifications.cancel({ notifications: [0, 1, 2, 3, 4, 5, 6].map(d => ({ id: 100 + d })) }).catch(() => {})
    const r = S.reminder
    if (!r?.on) return true
    let perm = await LocalNotifications.checkPermissions()
    if (perm.display !== 'granted' && interactive) perm = await LocalNotifications.requestPermissions()
    if (perm.display !== 'granted') return false
    const [hour, minute] = (r.time || '08:00').split(':').map(Number)
    const notifications = Object.entries(S.week || {})
      .filter(([, rid]) => rid && (S.routines || []).some(x => x.id === rid))
      .map(([day, rid]) => ({
        id: 100 + Number(day),
        title: t('Workout day'),
        body: t('{0} is on the plan today — let’s go!', S.routines.find(x => x.id === rid).name),
        // Capacitor weekdays are 1 (Sunday) … 7 (Saturday); S.week uses getDay() 0…6.
        schedule: { on: { weekday: Number(day) + 1, hour, minute }, allowWhileIdle: true },
      }))
    if (notifications.length) await LocalNotifications.schedule({ notifications })
    return true
  } catch (e) { return false }
}

const clockStr = sec => Math.floor(Math.max(0, sec) / 60) + ':' + String(Math.max(0, sec) % 60).padStart(2, '0')

// Register notification action buttons (-15s, +15s, Skip) and event listener for the rest timer
export async function initMobileNotifications(store) {
  if (!MOBILE) return
  try {
    if (RestTimerNative) {
      RestTimerNative.addListener('onRestAction', ({ action }) => {
        if (action === 'skip' || action === 'completed') {
          store.getState().stopRest(true)
        } else if (action === 'plus_15' || action === 'plus15') {
          store.getState().addRest(15, true)
        } else if (action === 'minus_15' || action === 'minus15') {
          store.getState().addRest(-15, true)
        } else if (action === 'started') {
          getNativeRestState().then(st => {
            if (st) store.getState().syncRestFromNative(st)
          })
        }
      })

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          getNativeRestState().then(st => {
            if (st) store.getState().syncRestFromNative(st)
          })
        }
      })
    }
    if (WorkoutWidgetNative) {
      WorkoutWidgetNative.addListener('onWidgetStateChanged', async () => {
        const st = await nativeLoad()
        if (st) {
          const { useStore } = await import('../store/useStore.js')
          useStore.getState().replaceState(st, false)
        }
      })

      const triggerAutoStart = async () => {
        const { useStore } = await import('../store/useStore.js')
        const { startFlow } = await import('../sheets.jsx')
        const { nav } = await import('./nav.js')
        const st = useStore.getState().S
        if (st.active) {
          nav('/workout')
          return
        }
        const dayOfWeek = new Date().getDay()
        const scheduledId = st.week ? st.week[dayOfWeek] : null
        const routine = scheduledId ? (st.routines || []).find(r => r.id === scheduledId) : null
        startFlow(routine ? routine.id : null)
      }

      WorkoutWidgetNative.addListener('onAutoStartWorkout', () => {
        triggerAutoStart()
      })

      try {
        const res = await WorkoutWidgetNative.checkPendingAutoStart()
        if (res && res.autoStart) {
          triggerAutoStart()
        }
      } catch (e) { /* ignore */ }
    }
  } catch (e) { /* ignore */ }
}

// Query native rest timer state (endsAt, remaining, running)
export async function getNativeRestState() {
  if (!MOBILE || !RestTimerNative) return null
  try {
    return await RestTimerNative.getRestState()
  } catch (e) { return null }
}

export async function getOverlayStatus() {
  if (!MOBILE || !RestTimerNative) return { granted: false, enabled: false }
  try {
    return await RestTimerNative.canDrawOverlays()
  } catch (e) { return { granted: false, enabled: false } }
}

export async function requestOverlayPermission() {
  if (!MOBILE || !RestTimerNative) return { granted: false }
  try {
    return await RestTimerNative.requestOverlayPermission()
  } catch (e) { return { granted: false } }
}

export async function setOverlayEnabled(enabled) {
  if (!MOBILE || !RestTimerNative) return { enabled: false }
  try {
    return await RestTimerNative.setOverlayEnabled({ enabled: !!enabled })
  } catch (e) { return { enabled: false } }
}

export async function setOverlayMinimized(minimized) {
  if (!MOBILE || !RestTimerNative) return
  try {
    await RestTimerNative.setOverlayMinimized({ minimized: !!minimized })
  } catch (e) { /* ignore */ }
}

// Scheduled ongoing rest timer notification widget
export async function scheduleRestNotification(seconds, meta = {}) {
  if (!MOBILE || !RestTimerNative) return
  try {
    const rawName = meta.exercise || ''
    const exName = toTitleCase(rawName)
    const setInfo = meta.set ? (meta.totalSets ? `${t('Set')} ${meta.set}/${meta.totalSets}` : `${t('Set')} ${meta.set}`) : ''
    const accentColor = (meta.accent && ACCENTS[meta.accent]) ? ACCENTS[meta.accent] : '#30d158'
    await RestTimerNative.startRest({
      seconds: Math.max(1, seconds),
      exercise: exName,
      set: setInfo,
      accentColor: accentColor
    })
  } catch (e) { /* ignore */ }
}

export async function addRestNotification(seconds) {
  if (!MOBILE || !RestTimerNative) return
  try {
    await RestTimerNative.addRest({ seconds })
  } catch (e) { /* ignore */ }
}

export async function cancelRestNotification() {
  if (!MOBILE || !RestTimerNative) return
  try {
    await RestTimerNative.stopRest()
  } catch (e) { /* ignore */ }
}

export async function sendTestLocalNotification() {
  if (!MOBILE || !RestTimerNative) return false
  try {
    await RestTimerNative.startRest({
      seconds: 90,
      exercise: 'Barbell Bench Press',
      set: 'Set 2/4',
      accentColor: '#30d158'
    })
    return true
  } catch (e) { return false }
}

// WKWebView can't do blob-URL downloads, so the backup goes out through the OS share sheet
// (Files, AirDrop, mail, …) from a temp file instead.
export async function shareExport(json, filename) {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
  const { Share } = await import('@capacitor/share')
  const w = await Filesystem.writeFile({ path: filename, directory: Directory.Cache, data: json, encoding: Encoding.UTF8 })
  await Share.share({ title: filename, url: w.uri })
}

// Save file using Android's native file picker (Storage Access Framework)
export async function saveBackupToFilePicker(json, filename) {
  if (NativeStorageAccess?.saveFile) {
    try {
      const res = await NativeStorageAccess.saveFile({ title: filename, content: json })
      saveAutoBackup(json)
      return res
    } catch (e) {
      if (e?.message && (e.message.toLowerCase().includes('cancel') || e.message.toLowerCase().includes('cancelled'))) {
        throw e
      }
      // On non-cancellation error, fall back to share sheet
    }
  }
  return shareExport(json, filename)
}

// Open file using Android's native file picker
export async function openBackupFromFilePicker() {
  if (NativeStorageAccess?.openFile) {
    try {
      const res = await NativeStorageAccess.openFile()
      return res?.content || null
    } catch (e) {
      if (e?.message && (e.message.toLowerCase().includes('cancel') || e.message.toLowerCase().includes('cancelled'))) {
        return null
      }
      throw e
    }
  }
  return null
}

// Automatically save a rolling backup to Documents/openGym
export async function saveAutoBackup(json) {
  if (NativeStorageAccess?.autoBackup) {
    try {
      await NativeStorageAccess.autoBackup({ content: json, filename: 'openGym-auto-backup.json' })
    } catch (e) {
      console.warn('Auto backup skipped:', e)
    }
  }
}
