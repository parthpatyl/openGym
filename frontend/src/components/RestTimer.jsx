import { useEffect, useRef } from 'react'
import { sileo } from 'sileo'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { toTitleCase } from '../lib/format.js'
import { MOBILE, getOverlayStatus, requestOverlayPermission, setOverlayMinimized } from '../lib/mobile.js'
import { confirmSheet } from '../sheets.jsx'
import Icon from './Icon.jsx'

const TIMER_TOAST_ID = 'opengym-timer'
const OVERLAY_PROMPT_KEY = 'og_overlay_prompted'
const clock = sec => Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')

function SileoTimerIcon() {
  const timer = useUI(s => s.timer)
  const work = useUI(s => s.work)
  const ringRef = useRef(null)
  const active = work || timer

  useEffect(() => {
    if (!active || !ringRef.current) return
    const radius = 8
    const circumference = 2 * Math.PI * radius
    let reqId

    const tickRing = () => {
      if (!ringRef.current) return
      const cur = useUI.getState()
      const a = cur.work || cur.timer
      if (!a) return
      const remainingMs = Math.max(0, a.endsAt - Date.now())
      const totalMs = Math.max(1, a.total * 1000)
      const fraction = Math.min(1, Math.max(0, remainingMs / totalMs))
      ringRef.current.setAttribute(
        'stroke-dasharray',
        `${(circumference * fraction).toFixed(2)} ${circumference.toFixed(2)}`,
      )
      if (remainingMs > 0) reqId = requestAnimationFrame(tickRing)
    }

    reqId = requestAnimationFrame(tickRing)
    return () => { if (reqId) cancelAnimationFrame(reqId) }
  }, [active?.endsAt, active?.total, !!work])

  if (!active) return null
  const strokeColor = work
    ? 'var(--acc)'
    : active.left <= 5
      ? 'var(--acc)'
      : active.left <= 20
        ? 'var(--orange)'
        : 'var(--acc)'

  return (
    <svg viewBox="0 0 22 22" width="18" height="18" style={{ transform: 'rotate(-90deg)', display: 'block' }}>
      <circle cx="11" cy="11" r="8" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2.4" />
      <circle
        ref={ringRef}
        cx="11"
        cy="11"
        r="8"
        fill="none"
        stroke={strokeColor}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray={`${(2 * Math.PI * 8).toFixed(2)} ${(2 * Math.PI * 8).toFixed(2)}`}
      />
    </svg>
  )
}

function SileoTimerHeaderTitle() {
  const timer = useUI(s => s.timer)
  const work = useUI(s => s.work)
  const minimized = useUI(s => s.timerMinimized)
  const setTimerMinimized = useUI(s => s.setTimerMinimized)
  const active = work || timer

  if (!active) return null
  const label = work ? toTitleCase(t('Timed hold')) : toTitleCase(t('Rest timer'))

  if (!minimized) {
    return (
      <span className="og-sileo-hdr-row">
        <span>{label}</span>
        <span
          role="button"
          tabIndex={0}
          aria-label={t('Minimize')}
          data-sileo-button="true"
          className="og-sileo-icon-pill"
          onPointerDown={e => e.stopPropagation()}
          onClick={e => {
            e.stopPropagation()
            setTimerMinimized(true)
            setOverlayMinimized(true)
          }}
        >
          <Icon name="chevronUp" size={13} />
        </span>
      </span>
    )
  }

  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={t('Expand')}
      data-sileo-button="true"
      className="og-sileo-hdr-row og-sileo-hdr-mini"
      onPointerDown={e => e.stopPropagation()}
      onClick={e => {
        e.stopPropagation()
        setTimerMinimized(false)
        setOverlayMinimized(false)
      }}
    >
      <span className="tabular-nums">{work ? t('Hold') : t('Rest')} · {clock(active.left)}</span>
      <span className="og-sileo-icon-pill">
        <Icon name="chevronDown" size={13} />
      </span>
    </span>
  )
}

function SileoTimerBody() {
  const timer = useUI(s => s.timer)
  const work = useUI(s => s.work)
  const { addRest, stopRest, finishWorkEarly, stopWork } = useUI()

  const active = work || timer
  if (!active) return null

  const pct = Math.min(100, Math.max(0, (active.left / Math.max(1, active.total)) * 100))

  if (work) {
    return (
      <div className="og-sileo-timer" onPointerDown={e => e.stopPropagation()}>
        <div className="og-sileo-row">
          <div>
            <div className="og-sileo-clock">{clock(work.left)}</div>
            <div className="og-sileo-sub">{toTitleCase(t('Timed hold'))}</div>
          </div>
          {work.label && (
            <div className="og-sileo-meta">
              <div className="og-sileo-ex">{toTitleCase(work.label)}</div>
            </div>
          )}
        </div>
        <div className="og-sileo-bar">
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="og-sileo-acts">
          <span
            role="button"
            tabIndex={0}
            aria-label={t('Cancel')}
            data-sileo-button="true"
            className="og-sileo-btn ghost"
            onPointerDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); stopWork() }}
          >
            <Icon name="xmark" size={16} />
          </span>
          <span
            role="button"
            tabIndex={0}
            aria-label={t('Done')}
            data-sileo-button="true"
            className="og-sileo-btn primary"
            onPointerDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); finishWorkEarly() }}
          >
            <Icon name="check" size={17} />
          </span>
        </div>
      </div>
    )
  }

  let statusText = t('Resting')
  let toneClass = 'calm'
  if (timer.left <= 5) {
    statusText = t('Get ready!')
    toneClass = 'urgent'
  } else if (timer.left <= 20) {
    statusText = t('Almost time')
    toneClass = 'warning'
  }

  return (
    <div className={`og-sileo-timer ${toneClass}`} onPointerDown={e => e.stopPropagation()}>
      <div className="og-sileo-row">
        <div>
          <div className="og-sileo-clock">{clock(timer.left)}</div>
          <div className="og-sileo-sub">{toTitleCase(statusText)}</div>
        </div>
        {timer.meta?.exercise && (
          <div className="og-sileo-meta">
            <div className="og-sileo-ex">{toTitleCase(timer.meta.exercise)}</div>
            {timer.meta.set && <div className="og-sileo-set">{toTitleCase(t('Set {0}', timer.meta.set))}</div>}
          </div>
        )}
      </div>
      <div className="og-sileo-bar">
        <i style={{ width: `${pct}%` }} />
      </div>
      <div className="og-sileo-acts">
        <span
          role="button"
          tabIndex={0}
          aria-label="-15s"
          data-sileo-button="true"
          className="og-sileo-btn"
          onPointerDown={e => e.stopPropagation()}
          onClick={e => { e.stopPropagation(); addRest(-15) }}
        >
          <Icon name="rotateCcw" size={14} />
          <span className="tabular-nums">15</span>
        </span>
        <span
          role="button"
          tabIndex={0}
          aria-label="+15s"
          data-sileo-button="true"
          className="og-sileo-btn"
          onPointerDown={e => e.stopPropagation()}
          onClick={e => { e.stopPropagation(); addRest(15) }}
        >
          <Icon name="rotateCw" size={14} />
          <span className="tabular-nums">15</span>
        </span>
        <span
          role="button"
          tabIndex={0}
          aria-label={t('Skip')}
          data-sileo-button="true"
          className="og-sileo-btn primary"
          onPointerDown={e => e.stopPropagation()}
          onClick={e => { e.stopPropagation(); stopRest() }}
        >
          <Icon name="skipForward" size={17} />
        </span>
      </div>
    </div>
  )
}

export default function RestTimer() {
  const timer = useUI(s => s.timer)
  const work = useUI(s => s.work)
  const minimized = useUI(s => s.timerMinimized)
  const isOn = !!(work || timer)

  const modeKey = work
    ? `work:${work.label || ''}:${minimized ? 'min' : 'exp'}`
    : timer
      ? `rest:${timer.meta?.exercise || ''}:${timer.meta?.set || ''}:${minimized ? 'min' : 'exp'}`
      : null

  useEffect(() => {
    document.body.classList.toggle('resting', isOn)
    return () => document.body.classList.remove('resting')
  }, [isOn])

  // Prompt once on Android for Display-over-other-apps so the floating timer pill works outside openGym.
  useEffect(() => {
    if (!MOBILE || !timer) return
    try {
      if (localStorage.getItem(OVERLAY_PROMPT_KEY)) return
    } catch {}
    let cancelled = false
    getOverlayStatus().then(st => {
      if (cancelled || !st || st.granted) return
      try {
        if (localStorage.getItem(OVERLAY_PROMPT_KEY)) return
        localStorage.setItem(OVERLAY_PROMPT_KEY, '1')
      } catch {}
      if (useUI.getState().sheets.length > 0) return
      confirmSheet({
        title: t('Show timer over other apps?'),
        message: t('Keep the rest timer visible after you leave openGym.'),
        confirmText: t('Allow'),
        cancelText: t('Not now'),
        onConfirm: () => { requestOverlayPermission() },
      })
    })
    return () => { cancelled = true }
  }, [!!timer])

  useEffect(() => {
    if (!modeKey) {
      sileo.dismiss(TIMER_TOAST_ID)
      return
    }
    sileo.show({
      id: TIMER_TOAST_ID,
      type: work ? 'action' : 'info',
      position: 'top-center',
      duration: 86400000,
      autopilot: minimized ? false : { expand: 40, collapse: 86400000 },
      icon: <SileoTimerIcon />,
      title: <SileoTimerHeaderTitle />,
      description: minimized ? undefined : <SileoTimerBody />,
    })
  }, [modeKey, !!work, minimized])

  return null
}
