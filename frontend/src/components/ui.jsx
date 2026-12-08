// openGym control set — Liquid UI (liquidcomponents.xyz) edition.
//
// Tier 1 (Cards & Lists): lightweight GPU CSS frosted glass for 60fps scrolling.
// Tier 2/3 (Buttons, Tabs, Switches, Sliders): liquidcomponents.xyz refraction & springs.

import { useRef, useState, forwardRef } from 'react'
import Icon from './Icon.jsx'
import { LiquidButton } from './ui/liquid-button'
import { LiquidSwitch } from './ui/liquid-switch'
import { LiquidSlider } from './ui/liquid-slider'
import { LiquidTabs, LiquidTabsList, LiquidTabsTrigger } from './ui/liquid-tabs'
import { useThemeAccent } from '../lib/theme.js'
import { cn } from '../lib/utils'

/* ============================ cards ============================ */

export function Card({ children, className = '', ...rest }) {
  return (
    <div className={cn('og-glass-card rounded-[22px]', className)} {...rest}>
      {children}
    </div>
  )
}

/* ============================ text ============================ */

export function NumberField({ value, onChange, decimal = true, nullable = false, className = '', ...rest }) {
  const [draft, setDraft] = useState(null)
  const committed = useRef(null)
  if (draft !== null && (committed.current ?? null) !== (value ?? null)) { setDraft(null); committed.current = null }
  const commit = raw => {
    let s = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '')
    const i = s.indexOf('.')
    if (i !== -1) s = decimal ? s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '') : s.slice(0, i)
    const n = s === '' || s === '.' ? (nullable ? null : 0) : Math.max(0, parseFloat(s))
    committed.current = n
    setDraft(s)
    onChange(n)
  }
  return (
    <input
      type="text"
      inputMode={decimal ? 'decimal' : 'numeric'}
      className={'num ' + className}
      value={draft ?? (value ?? '')}
      onFocus={e => e.target.select()}
      onChange={e => commit(e.target.value)}
      onBlur={() => { setDraft(null); committed.current = null }}
      {...rest}
    />
  )
}

export const TextField = forwardRef(function TextField({ className = '', ...rest }, ref) {
  return <input ref={ref} className={'field ' + className} {...rest} />
})

export function TextArea({ className = '', ...rest }) {
  return <textarea className={'field area ' + className} {...rest} />
}

export function SearchField({ value, onChange, onClear, className = '', placeholder = 'Search…', ...rest }) {
  return (
    <div className={cn('og-search', className)}>
      <Icon name="magnifier" className="lead" />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={onChange}
        {...rest}
      />
      {!!value && (
        <button
          type="button"
          className="clear"
          onClick={onClear}
          aria-label="Clear"
        >
          <Icon name="xmark" />
        </button>
      )}
    </div>
  )
}

/* ============================ switch ============================ */

export function Switch({ checked, onChange, disabled }) {
  const { accentHex } = useThemeAccent()
  return (
    <LiquidSwitch
      checked={!!checked}
      onCheckedChange={v => onChange?.(v)}
      disabled={!!disabled}
      tint={accentHex}
      size="regular"
    />
  )
}

/* ============================ segmented ============================ */

export function Segmented({ options, value, onChange, className = '', ariaLabel = 'Options' }) {
  const isInline = className.includes('seg-inline')
  const valStr = value != null ? String(value) : undefined

  const handleChange = nextStr => {
    const found = options.find(o => String(o.value) === nextStr)
    if (found) onChange(found.value)
  }

  return (
    <LiquidTabs
      value={valStr}
      onValueChange={handleChange}
      className={cn(isInline ? 'w-auto' : 'w-full', className)}
    >
      <LiquidTabsList
        aria-label={ariaLabel}
        size={isInline ? 'small' : 'regular'}
        className={cn(isInline ? 'min-w-0' : 'w-full min-w-0')}
      >
        {options.map(o => (
          <LiquidTabsTrigger
            key={String(o.value)}
            value={String(o.value)}
            aria-label={typeof o.label === 'string' && o.label ? o.label : String(o.value)}
          >
            {o.icon && <Icon name={o.icon} />}
            {o.label !== undefined && o.label !== null && o.label !== '' && <span>{o.label}</span>}
          </LiquidTabsTrigger>
        ))}
      </LiquidTabsList>
    </LiquidTabs>
  )
}

/* ============================ stepper ============================ */

export function Stepper({ value, step = 1, onChange, decimal = true, className = '', label, unit }) {
  const set = v => onChange(Math.max(0, Math.round((v || 0) * 100) / 100))
  const inner = (
    <div className={'stp ' + className}>
      <button onClick={() => set((+value || 0) - step)} aria-label="Decrease"><Icon name="minus" /></button>
      <span className="val">
        <NumberField value={value} decimal={decimal} onChange={onChange} />
        {unit && <i>{unit}</i>}
      </span>
      <button onClick={() => set((+value || 0) + step)} aria-label="Increase"><Icon name="plus" /></button>
    </div>
  )
  if (!label) return inner
  return <div className="stp-w"><span className="stp-l">{label}</span>{inner}</div>
}

/* ============================ slider ============================ */

export function Slider({ value, min = 0, max = 100, step = 1, onChange, className = '' }) {
  const { accentHex } = useThemeAccent()
  const clamped = Math.min(max, Math.max(min, Number(value) || min))
  return (
    <div data-nodrag className={cn('w-full py-1', className)}>
      <LiquidSlider
        value={[clamped]}
        min={min}
        max={max}
        step={step}
        onValueChange={([v]) => onChange?.(v)}
        tint={accentHex}
        size="regular"
        className="w-full"
      />
    </div>
  )
}

/* ============================ checkbox ============================ */

export function Check({ checked, onChange, className = '', size }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={!!checked}
      className={cn('og-chk', checked && 'on', className)}
      style={size ? { width: size, height: size } : undefined}
      onClick={() => onChange?.(!checked)}
    >
      <Icon name="check" />
    </button>
  )
}

/* ============================ grouped list ============================ */

export function Section({ title, footer, children, className = '' }) {
  return (
    <section className={'sect ' + className}>
      {title && <h2 className="sect-t">{title}</h2>}
      <div className="sect-b">{children}</div>
      {footer && <p className="sect-f">{footer}</p>}
    </section>
  )
}

export function Row({ icon, iconTint, title, subtitle, value, accessory = 'none', onClick, danger, children, className = '' }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag className={'lrow' + (onClick ? ' tap' : '') + (danger ? ' danger' : '') + ' ' + className} onClick={onClick}>
      {icon && <span className="lrow-i" style={iconTint ? { '--tint': iconTint } : null}><Icon name={icon} /></span>}
      <span className="lrow-m">
        <span className="lrow-t">{title}</span>
        {subtitle && <span className="lrow-s">{subtitle}</span>}
      </span>
      {children}
      {value != null && <span className="lrow-v">{value}</span>}
      {accessory === 'chevron' && <Icon name="chevronRight" className="lrow-c" />}
      {accessory === 'check' && <Icon name="check" className="lrow-k" />}
    </Tag>
  )
}

/* ============================ picker ============================ */

export function SelectRow({ icon, iconTint, title, value, options, onChange, sheetTitle }) {
  const cur = options.find(o => o.value === value)
  const open = () => {
    const { openSheet } = require_ui()
    const h = openSheet(close => (
      <>
        <h3>{sheetTitle || title}</h3>
        <div className="sect-b">
          {options.map(o => (
            <button key={o.value} className="lrow tap" onClick={() => { close(); onChange(o.value) }}>
              <span className="lrow-m"><span className="lrow-t">{o.label}</span>
                {o.subtitle && <span className="lrow-s">{o.subtitle}</span>}</span>
              {o.value === value && <Icon name="check" className="lrow-k" />}
            </button>
          ))}
        </div>
        <div style={{ height: 8 }} />
      </>
    ))
    return h
  }
  return (
    <Row icon={icon} iconTint={iconTint} title={title} value={cur ? cur.label : value} accessory="chevron" onClick={open} />
  )
}

let _ui = null
export function bindUI(store) { _ui = store }
function require_ui() {
  if (!_ui) throw new Error('ui store not bound — call bindUI(useUI) once at boot')
  return _ui.getState()
}

/* ============================ buttons ============================ */

export function Button({ variant = 'plain', size, icon, trailingIcon, children, className = '', style, ...rest }) {
  const { accentHex, onAccentHex } = useThemeAccent()

  if (variant === 'ghost' || variant === 'plain' || size === 'xs') {
    return (
      <button className={`btn ${variant}${size ? ' ' + size : ''} ${className}`} style={style} {...rest}>
        {icon && <Icon name={icon} />}
        {children && <span>{children}</span>}
        {trailingIcon && <Icon name={trailingIcon} />}
      </button>
    )
  }

  const liquidSize = size === 'sm' ? 'small' : size === 'lg' ? 'large' : 'regular'
  const widthCls = size ? '' : 'w-full'

  const content = (
    <span className="inline-flex items-center justify-center gap-2">
      {icon && <Icon name={icon} />}
      {children && <span>{children}</span>}
      {trailingIcon && <Icon name={trailingIcon} />}
    </span>
  )

  if (variant === 'primary') {
    return (
      <LiquidButton
        variant="primary"
        size={liquidSize}
        tint={accentHex}
        className={cn(widthCls, className)}
        style={{ color: onAccentHex, ...style }}
        {...rest}
      >
        {content}
      </LiquidButton>
    )
  }

  if (variant === 'danger') {
    return (
      <LiquidButton
        variant="destructive"
        size={liquidSize}
        errorTint="#ff453a"
        className={cn(widthCls, className)}
        style={style}
        {...rest}
      >
        {content}
      </LiquidButton>
    )
  }

  if (variant === 'tinted') {
    return (
      <LiquidButton
        variant="glass"
        size={liquidSize}
        tint={accentHex}
        className={cn(widthCls, className)}
        style={{ color: accentHex, ...style }}
        {...rest}
      >
        {content}
      </LiquidButton>
    )
  }

  return (
    <LiquidButton
      variant="glass"
      size={liquidSize}
      className={cn(widthCls, className)}
      style={style}
      {...rest}
    >
      {content}
    </LiquidButton>
  )
}
