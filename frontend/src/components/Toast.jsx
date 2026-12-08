import { Toaster } from 'sileo'
import { useStore } from '../store/useStore.js'

export default function Toast() {
  const themePref = useStore(s => s.S?.theme || 'dark')
  // Keep fill solid so Sileo's gooey SVG filter edges stay razor-sharp;
  // glass translucency + rim specular sheen are applied on [data-sileo-canvas] in glass-theme.css.
  const sileoTheme = themePref === 'light' ? 'dark' : 'light'
  const fill = themePref === 'light' ? '#eef3fc' : '#141a29'

  return (
    <Toaster
      position="top-center"
      theme={sileoTheme}
      offset={{ top: 'calc(max(var(--sat), 28px) - 6px)' }}
      options={{ fill, roundness: 20 }}
    />
  )
}
