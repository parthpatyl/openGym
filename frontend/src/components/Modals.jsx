import { useEffect, useRef } from 'react'
import { useUI } from '../store/useUI.js'
import { LiquidGlass, liquidPanelMaterial } from './ui/liquid-glass'
import { cn } from '../lib/utils'

// One bottom sheet (or centered dialog) with swipe-to-dismiss.
function Sheet({ sheet }) {
  const { closeSheet } = useUI()
  const shellRef = useRef(null)
  const scrollRef = useRef(null)
  const drag = useRef({ startY: null, delta: 0 })

  const onTouchStart = e => {
    const el = scrollRef.current
    // a gesture that begins on a slider (or opted-out control) belongs to that control,
    // not to the sheet's swipe-to-dismiss — so it keeps working while you drag
    if (e.target.closest && e.target.closest('input[type=range], [data-nodrag]')) {
      drag.current = { startY: null, delta: 0 }
      return
    }
    drag.current = { startY: el && el.scrollTop <= 0 ? e.touches[0].clientY : null, delta: 0 }
  }
  const onTouchMove = e => {
    const el = scrollRef.current, shell = shellRef.current, d = drag.current
    if (d.startY === null || !el || !shell) return
    d.delta = e.touches[0].clientY - d.startY
    if (d.delta > 0 && el.scrollTop <= 0) {
      e.preventDefault()
      shell.style.transition = 'none'
      shell.style.transform = `translateY(${d.delta}px)`
    } else d.delta = 0
  }
  const onTouchEnd = () => {
    const shell = shellRef.current, d = drag.current
    if (d.startY === null || !shell) return
    shell.style.transition = 'transform .2s'
    if (d.delta > 90 && !sheet.locked) { shell.style.transform = 'translateY(110%)'; setTimeout(() => closeSheet(sheet.id), 180) }
    else shell.style.transform = ''
    d.startY = null
  }

  // non-passive touchmove so preventDefault works (bottom sheets only; centered dialogs have no scrollRef)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    return () => el.removeEventListener('touchmove', onTouchMove)
  }, [])

  const close = () => closeSheet(sheet.id)
  if (sheet.kind === 'center') {
    return (
      <div>
        <div className="mback" onClick={() => { if (!sheet.locked) close() }} />
        <LiquidGlass
          className={cn(liquidPanelMaterial, 'center og-center rounded-[28px]')}
          lens={{ frost: 24, refraction: 14, bezel: 20, chroma: 0.35 }}
        >
          {sheet.render(close)}
        </LiquidGlass>
      </div>
    )
  }
  return (
    <div>
      <div className="mback" onClick={() => { if (!sheet.locked) close() }} />
      <div className="sheet og-sheet-shell" ref={shellRef}>
        <div className="og-sheet-glass">
          <div className="og-sheet-scroll" ref={scrollRef} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            <div className="grab" />
            {sheet.render(close)}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function Modals() {
  const sheets = useUI(s => s.sheets)

  // lock the page behind any open sheet (iOS-safe)
  useEffect(() => {
    if (!sheets.length) return
    const y = window.scrollY || 0
    const b = document.body.style
    b.position = 'fixed'; b.top = -y + 'px'; b.left = '0'; b.right = '0'; b.width = '100%'
    return () => {
      b.position = b.top = b.left = b.right = b.width = ''
      window.scrollTo(0, y)
    }
  }, [sheets.length > 0])

  if (!sheets.length) return null
  return (
    <div id="modal-root" className="open">
      {sheets.map(s => <Sheet key={s.id} sheet={s} />)}
    </div>
  )
}
