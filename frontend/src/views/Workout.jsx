import { useEffect, useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exOr } from '../lib/exercises.js'
import { effectiveRoutine, lastEntryFor, bestWeightFor, buildSets, setsDoneActive, supersetUnits, unitOf, setLabel, modeOf, isBw, isPerSide, sideReps, repStep, EFFORT, effortOf, stepEffort, capEffort, defaultConfig } from '../lib/history.js'
import { fmtNum, fmtDate, todayISO, exCount, DAYN } from '../lib/format.js'
import { beep, vibrate } from '../lib/sound.js'
import { haptic } from '../lib/haptic.js'
import { t } from '../lib/i18n.js'
import { api } from '../lib/api.js'
import Media from '../components/Media.jsx'
import { startFlow, exercisePicker, exConfigSheet, exerciseDetailSheet, topWeightSheet, finishWorkout, workoutCompleteSheet, confirmSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { Button, Card, Check, NumberField } from '../components/ui.jsx'
import { nextPrescription, applyPrescription } from '../lib/progression.js'
import { glyphOf } from '../lib/glyphs.js'

/* ---------- start chooser (no active workout) ---------- */
function StartChooser() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const todayR = effectiveRoutine(S, todayISO())
  const todayOvr = S.dayPlan[todayISO()] !== undefined
  const others = S.routines.filter(r => r !== todayR && !r.archived)
  return <div className="narrow">
    <div className="hdr"><div><h1>{t('Start workout')}</h1><div className="sub">{t(DAYN[new Date().getDay()])} — {todayR ? t('today is {0}', todayR.name) : t('rest day, but no one’s stopping you')}</div></div></div>
    {todayR && <Card style={{ borderColor: 'var(--acc-line)' }}>
      <h2 className="accent">{t("Today's plan")}{todayOvr ? ' · ' + t('rescheduled') : ''}</h2>
      <div className="row between" style={{ marginBottom: 12 }}>
        <div><div className="big">{todayR.name}</div><div className="muted small">{exCount(todayR.ex.length)}</div></div>
        <span className="lrow-i" style={{ width: 38, height: 38, borderRadius: 9, fontSize: 22 }}><Icon name={glyphOf(todayR.emoji)} /></span>
      </div>
      <Button variant="primary" icon="play" onClick={() => startFlow(todayR.id)}>{t('Start {0}', todayR.name)}</Button>
    </Card>}
    {others.length > 0 && <><h4 className="sec">{t('Other routines')}</h4>
      <div className="list">{others.map(r => <div key={r.id} className="item" onClick={() => startFlow(r.id)}>
        <span className="lrow-i"><Icon name={glyphOf(r.emoji)} /></span>
        <div className="grow"><div className="tt">{r.name}</div><div className="ss">{exCount(r.ex.length)}</div></div>
        <span className="tag acc">{t('Start')}</span></div>)}</div></>}
    <div style={{ height: 14 }} />
    <Button icon="shuffle" onClick={() => startFlow(null)}>{t('Freestyle workout (pick as you go)')}</Button>
    {!S.routines.length && <><div style={{ height: 10 }} /><Button variant="primary" onClick={() => nav('/plan')}>{t('Build a plan first')}</Button></>}
  </div>
}

/* ---------- elapsed clock (isolated so the workout tree doesn't re-render every second) ---------- */
function Elapsed({ start }) {
  const [t, setT] = useState('0:00')
  useEffect(() => {
    const tick = () => { const s = Math.floor((Date.now() - start) / 1000); setT(Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')) }
    tick(); const iv = setInterval(tick, 1000); return () => clearInterval(iv)
  }, [start])
  return <span>{t}</span>
}

/* ---------- stackable exercise GIF + strength curve card ---------- */
function StrengthCurvePanel({ ex, points, unit, compact, onDetails }) {
  const min = Math.min(...points.map(p => p.w))
  const max = Math.max(...points.map(p => p.w))
  const range = max - min || 1
  const w = 280, h = compact ? 64 : 112, pad = 8
  const pts = points.map((p, i) => {
    const x = pad + (i / (points.length - 1)) * (w - 2 * pad)
    const y = h - pad - ((p.w - min) / range) * (h - 2 * pad)
    return { x, y, p }
  })
  const coords = pts.map(pt => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ')
  const areaCoords = `${pts[0].x.toFixed(1)},${h - pad} ${coords} ${pts[pts.length - 1].x.toFixed(1)},${h - pad}`
  const delta = points[points.length - 1].w - points[0].w
  const deltaSign = delta > 0 ? '+' : ''
  const latest = points[points.length - 1].w

  return (
    <div className={'ex-curve-card' + (compact ? ' compact' : '')}>
      <div className="row between" style={{ paddingRight: 86 }}>
        <div>
          <div className="row" style={{ gap: 5, fontSize: 12, fontWeight: 600, color: 'var(--label)' }}>
            <Icon name="chartLine" size={13} style={{ color: 'var(--acc)' }} />
            <span>{t('Strength curve')}</span>
          </div>
          <div className="dim" style={{ fontSize: 11, marginTop: 2 }}>
            {points.length} {t('sessions')} · {t('Best:')} {fmtNum(max)} {unit}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-.02em', lineHeight: 1.1 }}>
            {fmtNum(latest)} <span className="muted" style={{ fontSize: 11, fontWeight: 500 }}>{unit}</span>
          </div>
          <div style={{ fontSize: 11, fontWeight: 600, color: delta >= 0 ? 'var(--acc)' : 'var(--red)' }}>
            {deltaSign}{fmtNum(delta)} {unit}
          </div>
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: compact ? 58 : 104, overflow: 'visible', margin: '6px 0 4px' }}>
        <defs>
          <linearGradient id={`sg-${ex.id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--acc)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--acc)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon fill={`url(#sg-${ex.id})`} points={areaCoords} />
        <polyline
          fill="none"
          stroke="var(--acc)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={coords}
        />
        {pts.map((pt, i) => (
          <circle
            key={i}
            cx={pt.x}
            cy={pt.y}
            r={i === pts.length - 1 ? 4 : 2.3}
            fill={i === pts.length - 1 ? 'var(--acc)' : 'var(--label-3)'}
          />
        ))}
      </svg>
      <div className="row between" style={{ marginTop: 2 }}>
        <span className="dim" style={{ fontSize: 11 }}>{fmtDate(points[0].d)} → {fmtDate(points[points.length - 1].d)}</span>
        <Button size="xs" variant="ghost" onClick={e => { e.stopPropagation(); onDetails() }}>{t('Details')}</Button>
      </div>
    </div>
  )
}

function ExerciseMediaStack({ ex, workouts, unit, compact, onDetails }) {
  const [front, setFront] = useState('gif')
  const swipeRef = useRef(null)

  useEffect(() => { setFront('gif') }, [ex.id])

  const points = (workouts || [])
    .filter(w => (w.entries || []).some(e => e.id === ex.id))
    .slice(-7)
    .map(w => {
      const ent = w.entries.find(e => e.id === ex.id)
      const topW = Math.max(0, ...((ent?.sets || []).filter(s => s.done).map(s => s.w || 0)))
      return { d: w.d, w: topW }
    })
    .filter(p => p.w > 0)

  const hasGif = !!ex?.gif
  const hasCurve = points.length >= 2
  if (!hasGif && !hasCurve) return null

  const stackable = hasGif && hasCurve
  const activeView = !hasGif ? 'curve' : !hasCurve ? 'gif' : front
  const flip = () => {
    if (!stackable) return
    haptic('light')
    setFront(v => (v === 'gif' ? 'curve' : 'gif'))
  }

  const delta = hasCurve ? points[points.length - 1].w - points[0].w : 0
  const deltaSign = delta > 0 ? '+' : ''

  const onPointerDown = e => {
    if (!stackable) return
    swipeRef.current = { x: e.clientX, y: e.clientY }
  }
  const onPointerUp = e => {
    if (!stackable || !swipeRef.current) return
    const dx = e.clientX - swipeRef.current.x
    const dy = e.clientY - swipeRef.current.y
    swipeRef.current = null
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.3) flip()
  }

  return (
    <div
      className={'ex-deck' + (stackable ? ' has-back' : '')}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { swipeRef.current = null }}
    >
      {stackable && (
        <div
          className="ex-deck-back"
          role="button"
          tabIndex={0}
          aria-label={activeView === 'gif' ? t('Show strength curve') : t('Show exercise demo')}
          onClick={flip}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip() } }}
        >
          <span className="row" style={{ gap: 5 }}>
            <Icon name={activeView === 'gif' ? 'chartLine' : 'play'} size={12} style={{ color: 'var(--acc)' }} />
            <span>{activeView === 'gif' ? `${t('Strength curve')} (${points.length})` : t('Exercise demo')}</span>
          </span>
          <span style={{ color: activeView === 'gif' ? (delta >= 0 ? 'var(--acc)' : 'var(--red)') : 'var(--label-2)', fontWeight: 600 }}>
            {activeView === 'gif' ? `${deltaSign}${fmtNum(delta)} ${unit}` : t('Tap')}
          </span>
        </div>
      )}
      <Card className="ex-deck-front" blur={8} tint={0.07}>
        {stackable && (
          <button
            type="button"
            className="ex-deck-pill"
            onClick={e => { e.stopPropagation(); flip() }}
            aria-label={activeView === 'gif' ? t('Switch to strength curve') : t('Switch to exercise demo')}
          >
            <Icon name={activeView === 'gif' ? 'chartLine' : 'play'} size={13} style={{ color: 'var(--acc)' }} />
            <span>{activeView === 'gif' ? t('Curve') : t('Demo')}</span>
          </button>
        )}
        {activeView === 'gif' ? (
          <Media ex={ex} key={ex.id} compact={compact} minimizable />
        ) : (
          <StrengthCurvePanel ex={ex} points={points} unit={unit} compact={compact} onDetails={onDetails} />
        )}
      </Card>
    </div>
  )
}

/* ---------- one exercise block (reps: weight×reps · time: a held duration · cardio: duration+speed) ---------- */
function ExerciseBlock({ entryIdx, compact, onToggle, onField, onAddSet, onRemoveSet, onStartTimed }) {
  const S = useStore(s => s.S)
  const working = useUI(s => s.work)
  const entry = S.active.entries[entryIdx]
  const ex = exOr(entry.id)
  const mode = modeOf({ ...(entry.target || {}), id: entry.id })
  const cardio = mode === 'cardio'
  const timed = mode === 'time'
  const last = lastEntryFor(S, entry.id)
  // The same number the "confirm your working weight" sheet calls your best, so the two
  // never disagree inside one session: heaviest logged set, or the working weight you kept.
  const best = cardio ? 0 : Math.max(bestWeightFor(S, entry.id), (S.exWeights[entry.id] || {}).w || 0)
  const lpTimer = useRef(null)
  const lpStart = useRef(null)
  const [holdingIdx, setHoldingIdx] = useState(null)

  const onCopyDown = fromIdx => {
    const src = entry.sets[fromIdx]
    if (!src) return
    let copied = 0
    for (let j = fromIdx + 1; j < entry.sets.length; j++) {
      if (!entry.sets[j].done) {
        if (src.w !== undefined) onField(j, 'w', src.w)
        if (src.r !== undefined) onField(j, 'r', src.r)
        if (src.sec !== undefined) onField(j, 'sec', src.sec)
        if (src.min !== undefined) onField(j, 'min', src.min)
        if (src.speed !== undefined) onField(j, 'speed', src.speed)
        copied++
      }
    }
    if (copied > 0) {
      haptic('medium')
      useUI.getState().toast(t('Copied values to {0} sets below', copied))
    }
  }

  const startLongPress = (i, e) => {
    cancelLongPress()
    if (e?.target?.closest?.('input, textarea')) return
    try { window.getSelection?.()?.removeAllRanges?.() } catch {}
    lpStart.current = e ? { x: e.clientX, y: e.clientY } : null
    setHoldingIdx(i)
    lpTimer.current = setTimeout(() => {
      try { window.getSelection?.()?.removeAllRanges?.() } catch {}
      setHoldingIdx(null)
      lpStart.current = null
      onCopyDown(i)
    }, 450)
  }

  const moveLongPress = e => {
    if (!lpStart.current) return
    const dx = e.clientX - lpStart.current.x
    const dy = e.clientY - lpStart.current.y
    if (Math.hypot(dx, dy) > 8) cancelLongPress()
  }

  const cancelLongPress = () => {
    if (lpTimer.current) {
      clearTimeout(lpTimer.current)
      lpTimer.current = null
    }
    lpStart.current = null
    setHoldingIdx(null)
  }
  // What the progression policy decided for this session, and why (issue #17). Computed when
  // the session was built so the reason matches the numbers already in the rows.
  const plan = entry.plan
  // A bodyweight set has no weight to type, so the column is not there (issue #32) — one
  // stepper instead of two, which is the whole point of the flag. Adding a belt weight in the
  // config brings it back, now labelled as the addition it is.
  const cfg = { ...(entry.target || {}), id: entry.id }
  const bw = !cardio && isBw(cfg)
  const added = bw && entry.sets.some(s => s.w > 0)
  const loadCol = { f: 'w', step: 2.5, dec: true, hd: bw ? t('Added ({0})', S.unit) : t('Weight ({0})', S.unit) }
  // The reps column is the total in every mode, unilateral included — the stepper walks in
  // twos there so the number you land on is one you can actually split evenly.
  const repCol = { f: 'r', step: repStep(cfg), dec: false, hd: t('Reps') }
  const col1 = cardio ? { f: 'min', step: 1, dec: false, hd: t('Duration (min)') }
    : timed ? { f: 'sec', step: 5, dec: false, hd: t('Seconds') }
      : (bw && !added) ? repCol : loadCol
  const col2 = cardio ? { f: 'speed', step: 0.5, dec: true, hd: t('Speed (km/h)') }
    : timed ? ((bw && !added) ? null : loadCol)
      : (bw && !added) ? null : repCol
  // Effort (RIR or RPE, whichever the profile logs) only makes sense for weighted rep sets,
  // not cardio/timed holds, and is opt-in since it adds a third stepper to every row. `opt`
  // because an unlogged effort is not the same as 0 — RIR 0 says the set went to failure.
  const kind = effortOf(S)
  const eff = EFFORT[kind]
  const col3 = mode === 'reps' && eff ? { ...eff, eff: kind, dec: true, opt: true, hd: t(eff.hd) } : null
  // The effort column walks its own scale — see stepEffort. Weight and reps step up from 0
  // with no ceiling, as they always did.
  const bump = (s, i, col, dir) => {
    if (col.eff) return onField(i, col.f, stepEffort(col.eff, s[col.f], dir))
    onField(i, col.f, Math.max(0, Math.round(((s[col.f] || 0) + dir * col.step) * 100) / 100))
  }
  // Uses the shared stepper markup so a set row picks up the same control styling
  // as every other +/- field in the app.
  const cell = (s, i, col, cls) => (
    <div className={'stp ' + cls}>
      <button aria-label="Decrease" onClick={() => bump(s, i, col, -1)}><Icon name="minus" /></button>
      {/* a typed effort is capped — there is no RPE 12, and 12 reps in reserve is a warm-up */}
      <span className="val"><NumberField decimal={col.dec} nullable={col.opt} value={s[col.f] ?? ''}
        onChange={v => onField(i, col.f, col.eff ? capEffort(col.eff, v) : v)} /></span>
      <button aria-label="Increase" onClick={() => bump(s, i, col, 1)}><Icon name="plus" /></button>
    </div>
  )
  return <>
    <ExerciseMediaStack ex={ex} workouts={S.workouts} unit={S.unit} compact={compact} onDetails={() => exerciseDetailSheet(ex)} />
    <div className="row between" style={{ marginBottom: 6 }}>
      <div style={{ fontSize: compact ? 17 : 20, fontWeight: 600, letterSpacing: '-.02em', textTransform: 'capitalize', lineHeight: 1.2 }}>{ex.n}</div>
      <button className="iconbtn" aria-label={t('Details')} onClick={() => exerciseDetailSheet(ex)}><Icon name="info" /></button>
    </div>
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
      {cardio && <span className="tag acc"><Icon name="figureRun" />{t('Cardio')}</span>}
      {/* You log the total; this is the split, so the set in front of you is unambiguous
          without the rep count having to mean two different things (issue #31). */}
      {!cardio && !timed && isPerSide(cfg) && <span className="tag acc nocap"><Icon name="shuffle" />{t('{0} per side', fmtNum(sideReps(entry.sets.find(s => !s.done)?.r ?? entry.sets[0]?.r)))}</span>}
      {(ex.tg || ex.bp) && <span className="tag">{t(ex.tg || ex.bp)}</span>}
      {ex.eq && <span className="tag">{t(ex.eq)}</span>}
      {best > 0 && <span className="tag nocap">{t('Best:')} {fmtNum(best)} {S.unit}</span>}
      {entry.sets.some(s => s.done && s.w > best && best > 0) && (
        <span className="tag pr" style={{ borderColor: 'var(--yellow)', fontWeight: 600 }}>
          <Icon name="trophy" /> {t('New PR!')}
        </span>
      )}
    </div>
    {last && <div className="small dim" style={{ marginBottom: 4 }}>{t('Last time')} ({fmtDate(last.d)}): {last.sets.map(s => setLabel(entry.id, s, last.target)).join(', ')}</div>}
    {plan && plan.why && plan.kind !== 'off' && <div className={'progline' + (plan.kind === 'deload' ? ' warn' : '')}>
      <Icon name={plan.kind === 'up' ? 'arrowUp' : plan.kind === 'deload' ? 'arrowDown' : 'lightbulb'} />
      <span>{t(...plan.why)}</span>
    </div>}
    <Card style={{ marginTop: 10, marginBottom: 0 }}>
      {/* the header carries the same eff3 sizing as the rows, or the labels drift off their columns */}
      <div className={'sethead' + (col3 ? ' eff3' : '')}><span className="n-sp" /><span className="w-sp">{col1.hd}</span>{col2 && <span className="r-sp">{col2.hd}</span>}{col3 && <span className="eff-sp">{col3.hd}</span>}{timed && <span className="ck-sp" />}<span className="ck-sp" /></div>
      {entry.sets.map((s, i) => {
        const isPR = s.done && s.w > 0 && best > 0 && s.w > best
        return (
          <div
            key={i}
            className={'setrow' + (s.done ? ' done' : '') + (holdingIdx === i ? ' holding' : '') + (col3 ? ' eff3' : '')}
            onPointerDown={ev => startLongPress(i, ev)}
            onPointerMove={moveLongPress}
            onPointerUp={cancelLongPress}
            onPointerCancel={cancelLongPress}
            onPointerLeave={cancelLongPress}
            onContextMenu={ev => ev.preventDefault()}
          >
            <div
              className="n"
              title={t('Hold to copy values to sets below')}
              style={{ position: 'relative', cursor: 'pointer' }}
            >
              {i + 1}
              {isPR && (
                <span className="pr pr-badge" title={t('Personal Record!')}>
                  <Icon name="trophy" size={8} />PR
                </span>
              )}
            </div>
            {cell(s, i, col1, 'w')}
            {col2 && cell(s, i, col2, 'r')}
            {col3 && cell(s, i, col3, 'eff')}
            {/* A timed set is started, not typed: the timer counts the hold down and checks the
                set off itself. The checkbox stays for anyone who timed it on their own watch. */}
            {timed && <button className="setgo" aria-label={t('Start set')} disabled={s.done || !!working}
              onClick={() => onStartTimed(i)}><Icon name="play" /></button>}
            <Check checked={s.done} onChange={() => onToggle(i)} />
          </div>
        )
      })}
      <div style={{ height: 8 }} />
      <div className="row">
        <Button size="sm" icon="minus" disabled={entry.sets.length <= 1} onClick={onRemoveSet}>{t('Remove set')}</Button>
        <Button size="sm" icon="plus" onClick={onAddSet}>{t('Add set')}</Button>
      </div>
    </Card>
  </>
}

/* ---------- active workout ---------- */
function ActiveWorkout() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const { startRest, stopRest } = useUI()
  const A = S.active
  const units = supersetUnits(A.entries)
  const cur = Math.min(A.cur, Math.max(0, A.entries.length - 1))
  const unit = A.entries.length ? unitOf(units, cur) : []
  const unitIdx = units.findIndex(u => u === unit)
  const isSuperset = unit.length > 1

  const total = A.entries.reduce((n, e) => n + e.sets.length, 0)
  const done = setsDoneActive(A)

  const mutEntry = (idx, fn) => update(s => { fn(s.active.entries[idx]) }, true)
  // Clearing an optional field drops the key rather than storing null, so a set only carries
  // what was actually logged — in the session, in history and in a backup.
  const setField = (idx, i, field, v) => mutEntry(idx, e => {
    if (v == null) delete e.sets[i][field]; else e.sets[i][field] = v
  })
  const modeAt = idx => modeOf({ ...(A.entries[idx].target || {}), id: A.entries[idx].id })
  const addSet = idx => mutEntry(idx, e => {
    const l = e.sets[e.sets.length - 1]
    const m = modeOf({ ...(e.target || {}), id: e.id })
    if (m === 'cardio') e.sets.push({ min: l ? l.min : (e.target.min || 20), speed: l ? l.speed : (e.target.speed || 8), done: false })
    else if (m === 'time') e.sets.push({ sec: l ? l.sec : (e.target.sec || 45), w: l ? (l.w || 0) : (e.target.weight || 0), done: false })
    else e.sets.push({ w: l ? l.w : 0, r: l ? l.r : e.target.reps, done: false })
  })
  const removeSet = idx => mutEntry(idx, e => { if (e.sets.length > 1) e.sets.pop() })

  // A timed set is held, not typed. The work timer records what was actually held — an early
  // finish logs 0:38 of a 0:45 target rather than crediting the full prescription — and then
  // checks the set off through the normal path, so rest, supersets and the finish prompt all
  // behave exactly as they do for a reps set.
  const startTimed = (idx, i) => {
    const e = A.entries[idx]
    useUI.getState().startWork(e.sets[i].sec || 45, exOr(e.id).n, elapsed => {
      mutEntry(idx, en => { en.sets[i].sec = elapsed })
      if (!useStore.getState().S.active.entries[idx].sets[i].done) toggle(idx, i)
    })
  }

  const toggle = (idx, i) => {
    const m = modeAt(idx)
    const cardioEntry = m === 'cardio'
    const isLastUnit = unitIdx >= units.length - 1
    let askTop = false, exJustDone = false, workoutDone = false, loopToPending = null
    mutEntry(idx, e => {
      e.sets[i].done = !e.sets[i].done
      if (e.sets[i].done) {
        beep(S.sound, 1040, 0.12); vibrate([15, 40, 20])
        const isLastExInUnit = idx === unit[unit.length - 1]
        const unitDone = unit.every(ui => (ui === idx ? e : A.entries[ui]).sets.every(x => x.done))
        if (isLastExInUnit && !unitDone) {
          const exName = exOr(e.id)?.n || ''
          startRest(S.restSec, { exercise: exName, set: i + 2, totalSets: e.sets.length })
        }
        else if (unitDone) stopRest()

        const allDone = A.entries.every(ent => (ent === e ? e : ent).sets.every(x => x.done))
        if (allDone) {
          workoutDone = true
        } else if (unitDone && isLastUnit) {
          const pIdx = A.entries.findIndex(ent => (ent === e ? e : ent).sets.some(x => !x.done))
          if (pIdx !== -1) loopToPending = pIdx
        }

        // Only loaded reps training has a "working weight" worth confirming — a bodyweight
        // plank has nothing to put in that slider, and neither does a set of push-ups
        // (issue #32: the fewest taps that still record what happened).
        const loaded = m === 'reps' && !(isBw({ ...(e.target || {}), id: e.id }) && !e.sets.some(x => x.w > 0))
        if (e.sets.every(x => x.done)) { exJustDone = true; if (loaded && !e.asked) { e.asked = true; askTop = true } }
      }
    })
    // reps: topWeight first (it chains into the finish/continue prompt on the last unit).
    // cardio/timed or already-confirmed: go straight to the prompt.
    if (askTop) topWeightSheet(idx)
    else if (workoutDone) workoutCompleteSheet()
    else if (loopToPending !== null) {
      const pe = A.entries[loopToPending]
      const peEx = exOr(pe.id)
      const pCount = pe.sets.filter(s => !s.done).length
      update(s => { s.active.cur = loopToPending })
      useUI.getState().toast(t('Heading back to {0} · {1} sets pending', peEx.n || pe.id, pCount))
    }
    else if (exJustDone && cardioEntry) useUI.getState().toast(t('Cardio logged'))
    else if (exJustDone && m === 'time') useUI.getState().toast(t('Hold logged'))
  }

  // Live-presence heartbeat so the admin dashboard can show who's training now. Signed-in only —
  // guests have no server session. Reads fresh state each tick so progress stays current.
  useEffect(() => {
    if (!useStore.getState().user) return
    let stopped = false
    const ping = active => {
      const A2 = useStore.getState().S.active
      if (!A2) return
      const u = supersetUnits(A2.entries)
      const c = Math.min(A2.cur, Math.max(0, A2.entries.length - 1))
      const ui = u.findIndex(x => x.includes(c))
      const tot = A2.entries.reduce((n, e) => n + e.sets.length, 0)
      api('/api/activity', { method: 'POST', body: JSON.stringify({
        active, name: A2.name, exIdx: ui + 1, exTotal: u.length,
        setsDone: setsDoneActive(A2), setsTotal: tot, startedAt: A2.start
      }) }).catch(() => {})
    }
    ping(true)
    const iv = setInterval(() => { if (!stopped) ping(true) }, 20000)
    return () => {
      stopped = true; clearInterval(iv)
      // best-effort "left" signal: sendBeacon survives a tab close, fetch covers in-app nav
      try { navigator.sendBeacon?.('/api/activity', new Blob([JSON.stringify({ active: false })], { type: 'application/json' })) } catch { /* */ }
      api('/api/activity', { method: 'POST', body: JSON.stringify({ active: false }) }).catch(() => {})
    }
  }, [])

  const moveCurrentUnit = dir => {
    update(s => {
      const act = s.active
      if (!act) return
      const currentUnits = supersetUnits(act.entries)
      const uIdx = currentUnits.findIndex(u => u.includes(act.cur))
      const targetIdx = uIdx + dir
      if (uIdx < 0 || targetIdx < 0 || targetIdx >= currentUnits.length) return
      const unitA = currentUnits[uIdx].map(x => act.entries[x])
      const unitB = currentUnits[targetIdx].map(x => act.entries[x])
      const newEntries = []
      for (let k = 0; k < currentUnits.length; k++) {
        if (k === Math.min(uIdx, targetIdx)) {
          const first = dir > 0 ? unitB : unitA
          const second = dir > 0 ? unitA : unitB
          newEntries.push(...first, ...second)
        } else if (k === Math.max(uIdx, targetIdx)) {
          // already inserted
        } else {
          newEntries.push(...currentUnits[k].map(x => act.entries[x]))
        }
      }
      act.entries = newEntries
      const newUnits = supersetUnits(act.entries)
      act.cur = newUnits[targetIdx][0]
    })
  }

  const swapExercise = () => {
    exercisePicker(newEx => {
      update(s => {
        const entry = s.active.entries[cur]
        if (!entry) return
        entry.id = newEx.id
        entry.name = newEx.n
        entry.target = { ...defaultConfig(newEx.id), ...(entry.target || {}) }
        const m = modeOf({ ...entry.target, id: newEx.id })
        entry.sets.forEach(st => {
          if (m === 'cardio' && !st.min) { st.min = 20; st.speed = 8; delete st.r; delete st.w; delete st.sec }
          else if (m === 'time' && !st.sec) { st.sec = 45; delete st.min; delete st.speed; delete st.r }
          else if (m === 'reps' && !st.r) { st.r = 10; delete st.min; delete st.speed; delete st.sec }
        })
      })
      useUI.getState().toast(t('Swapped to {0}', newEx.n))
    })
  }

  const removeExercise = () => {
    const entry = A.entries[cur]
    if (!entry) return
    const exName = exOr(entry.id)?.n || entry.name || t('this exercise')
    confirmSheet({
      title: t('Remove exercise?'),
      message: t('Remove {0} from this workout session?', exName),
      confirmText: t('Remove'),
      danger: true,
      onConfirm: () => {
        update(s => {
          s.active.entries.splice(cur, 1)
          s.active.cur = Math.max(0, Math.min(cur, s.active.entries.length - 1))
        })
        useUI.getState().toast(t('{0} removed', exName))
      }
    })
  }

  return <div className="narrow">
    <div className="hdr">
      <button className="iconbtn" aria-label={t('Discard')} onClick={() => confirmSheet({ title: t('Discard workout?'), message: t('The sets you logged in this session will be lost.'), confirmText: t('Discard'), danger: true, onConfirm: () => { update(s => { s.active = null }); stopRest(); nav('/home') } })}><Icon name="xmark" /></button>
      <div style={{ textAlign: 'center' }}><div style={{ fontWeight: 600 }}>{A.name}</div><div className="sub"><Elapsed start={A.start} /> · {t('{0} sets', done + '/' + total)}</div></div>
      <button className="iconbtn" style={{ color: 'var(--acc)' }} aria-label={t('Finish')} onClick={finishWorkout}><Icon name="check" /></button>
    </div>
    <div className="wprog"><i style={{ width: (total ? done / total * 100 : 0) + '%' }} /></div>

    {A.entries.length ? <>
      <div className="muted small" style={{ marginBottom: 6 }}>{isSuperset ? t('Superset {0} / {1}', unitIdx + 1, units.length) : t('Exercise {0} / {1}', unitIdx + 1, units.length)}</div>
      {isSuperset ? (
        <div className="ss-card">
          <div className="ss-hd"><Icon name="link" />{t('Superset · do these back-to-back, rest after both')}</div>
          {unit.map((idx, k) => <div key={idx} className="ss-ex">
            {k > 0 && <div className="ss-amp">+</div>}
            <ExerciseBlock entryIdx={idx} compact
              onToggle={i => toggle(idx, i)} onField={(i, f, v) => setField(idx, i, f, v)} onAddSet={() => addSet(idx)} onRemoveSet={() => removeSet(idx)} onStartTimed={i => startTimed(idx, i)} />
          </div>)}
        </div>
      ) : (
        <ExerciseBlock entryIdx={cur} onToggle={i => toggle(cur, i)} onField={(i, f, v) => setField(cur, i, f, v)} onAddSet={() => addSet(cur)} onRemoveSet={() => removeSet(cur)} onStartTimed={i => startTimed(cur, i)} />
      )}
    </> : <div className="empty"><div className="ico"><Icon name="shuffle" /></div>{t('Freestyle workout — add your first exercise.')}</div>}

    <div style={{ height: 12 }} />
    <div className="row">
      <Button icon="chevronLeft" disabled={unitIdx <= 0} onClick={() => update(s => { s.active.cur = units[unitIdx - 1][0] })}>{t('Prev')}</Button>
      <Button trailingIcon="chevronRight" disabled={unitIdx < 0 || unitIdx >= units.length - 1} onClick={() => update(s => { s.active.cur = units[unitIdx + 1][0] })}>{t('Next')}</Button>
    </div>
    <div style={{ height: 10 }} />
    <Button onClick={() => exercisePicker(ex => exConfigSheet(ex, null, cfg => update(s => {
      const full = { ...cfg, id: ex.id }
      const plan = nextPrescription(s, full, s.routines.find(r => r.id === s.active.routineId))
      s.active.entries.push({ id: ex.id, name: ex.n, target: { ...cfg }, plan, sets: applyPrescription(buildSets(s, full), plan) })
      s.active.cur = s.active.entries.length - 1
    }), null, S.routines.find(r => r.id === A.routineId)))} icon="plus">{t('Add exercise')}</Button>
    {A.entries.length > 0 && <>
      <div style={{ height: 6 }} />
      <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
        <Button size="sm" icon="chevronUp" aria-label={t('Move up')}
          disabled={unitIdx <= 0} onClick={() => moveCurrentUnit(-1)}>{t('Move up')}</Button>
        <Button size="sm" trailingIcon="chevronDown" aria-label={t('Move down')}
          disabled={unitIdx < 0 || unitIdx >= units.length - 1} onClick={() => moveCurrentUnit(1)}>{t('Move down')}</Button>
      </div>
      <div style={{ height: 6 }} />
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <Button size="sm" icon="shuffle" aria-label={t('Swap exercise')} onClick={swapExercise}>{t('Swap exercise')}</Button>
      </div>
      <div style={{ height: 6 }} />
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <Button size="sm" icon="minus" style={{ color: 'var(--red)' }} onClick={removeExercise}>{t('Remove exercise')}</Button>
      </div>
    </>}
    <div style={{ height: 10 }} />
    {(() => {
      const exDone = A.entries.filter(e => e.sets.length && e.sets.every(s => s.done)).length
      const allDone = A.entries.length > 0 && exDone === A.entries.length
      const label = allDone ? t('Swipe to finish workout') : t('Swipe to finish · {0} exercises', exDone + '/' + A.entries.length)
      return <SwipeToFinish label={label} onFinish={finishWorkout} />
    })()}
    <div style={{ height: 40 }} />
  </div>
}

/* ---------- swipe to finish workout slider ---------- */
function SwipeToFinish({ label, onFinish }) {
  const trackRef = useRef(null)
  const [dragX, setDragX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const stateRef = useRef({ startX: 0, maxX: 0, active: false })

  const onPointerDown = e => {
    const track = trackRef.current
    if (!track) return
    const maxX = Math.max(1, track.clientWidth - 52)
    stateRef.current = { startX: e.clientX - dragX, maxX, active: true }
    setDragging(true)
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = e => {
    if (!stateRef.current.active) return
    const next = Math.max(0, Math.min(stateRef.current.maxX, e.clientX - stateRef.current.startX))
    setDragX(next)
  }

  const finishOrReset = () => {
    if (!stateRef.current.active) return
    stateRef.current.active = false
    setDragging(false)
    if (dragX >= stateRef.current.maxX * 0.82) {
      setDragX(stateRef.current.maxX)
      onFinish()
      setTimeout(() => setDragX(0), 250)
    } else {
      setDragX(0)
    }
  }

  const pct = stateRef.current.maxX > 0 ? Math.min(1, dragX / stateRef.current.maxX) : 0
  return (
    <div ref={trackRef} className="og-swipe-finish" role="slider" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct * 100)}>
      <div className="og-swipe-finish-fill" style={{ width: `${dragX + 48}px`, transition: dragging ? 'none' : 'width 240ms var(--ease)' }} />
      <span className="og-swipe-finish-label" style={{ opacity: Math.max(0, 1 - pct * 1.8) }}>{label}</span>
      <div
        className="og-swipe-finish-knob"
        style={{ transform: `translate3d(${dragX}px, 0, 0)`, transition: dragging ? 'none' : 'transform 240ms var(--ease)' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishOrReset}
        onPointerCancel={finishOrReset}
      >
        <Icon name="check" size={18} />
      </div>
    </div>
  )
}

export default function Workout() {
  const active = useStore(s => s.S.active)
  return active ? <ActiveWorkout /> : <StartChooser />
}
