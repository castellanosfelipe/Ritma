import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  BookOpen,
  Droplets,
  Flower2,
  Dumbbell,
  Languages,
  Headphones,
  Bike,
  Footprints,
  Apple,
  Brain,
  Leaf,
  Sun,
  Heart,
  Moon,
  Music,
  NotebookPen,
  Coffee,
  GraduationCap,
  Palette,
  Smile,
  HeartPulse,
  Camera,
  Code,
  Flame,
  Timer as TimerIcon,
  Laptop,
  Star,
  Mountain,
  Check,
  X,
  ChevronDown,
  LoaderCircle,
} from 'lucide-react'
import type { Habit, Timer } from './types'

export const icons = {
  BookOpen,
  Droplets,
  Flower2,
  Dumbbell,
  Languages,
  Headphones,
  Bike,
  Footprints,
  Apple,
  Brain,
  Leaf,
  Sun,
  Heart,
  Moon,
  Music,
  NotebookPen,
  Coffee,
  GraduationCap,
  Palette,
  Smile,
  HeartPulse,
  Camera,
  Code,
  Flame,
  Timer: TimerIcon,
  Laptop,
  Star,
  Mountain,
}
export const iconLabels = [
  'Libro',
  'Agua',
  'Flor',
  'Pesas',
  'Idiomas',
  'Auriculares',
  'Bicicleta',
  'Pasos',
  'Manzana',
  'Cerebro',
  'Hoja',
  'Sol',
  'Corazón',
  'Luna',
  'Música',
  'Cuaderno',
  'Café',
  'Estudios',
  'Pintura',
  'Sonrisa',
  'Salud',
  'Cámara',
  'Código',
  'Llama',
  'Tiempo',
  'Computadora',
  'Estrella',
  'Montaña',
]
export const colors = [
  '#8055df',
  '#318ee3',
  '#ef879f',
  '#f39b40',
  '#29ad88',
  '#d95a65',
  '#4da7ba',
  '#a963d1',
  '#8e9351',
]
export const colorLabels = [
  'Violeta',
  'Azul',
  'Rosa',
  'Naranja',
  'Verde',
  'Rojo',
  'Turquesa',
  'Lila',
  'Oliva',
]
export const weekdays = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
export const daysShort = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
export function habitStyle(color: string) {
  return { '--accent': color } as CSSProperties
}
export function HabitIcon({
  habit,
  size = 46,
}: {
  habit: Pick<Habit, 'icon' | 'color'>
  size?: number
}) {
  const Icon = icons[habit.icon as keyof typeof icons] ?? Star
  return (
    <span className="habit-icon" style={{ ...habitStyle(habit.color), width: size, height: size }}>
      <Icon size={Math.round(size * 0.53)} strokeWidth={1.95} />
    </span>
  )
}
export function Brand() {
  return (
    <div className="brand">
      <img src="/ritma.svg" width="39" height="39" alt="" />
      Ritma
    </div>
  )
}
export const num = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 3 })
export function formatTime(n: number) {
  const secs = Math.round(n * 60)
  const h = Math.floor(secs / 3600),
    m = Math.floor((secs % 3600) / 60),
    s = secs % 60
  return [h && h + ' h', m && m + ' min', s && s + ' s'].filter(Boolean).join(' ') || '0 min'
}
export function formatValue(n: number, h: Habit) {
  return h.type === 'time' ? formatTime(n) : num(n) + ' ' + h.unit
}
export function dateLabel(
  day: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }
) {
  return new Intl.DateTimeFormat('es-ES', { ...options, timeZone: 'UTC' })
    .format(new Date(day + 'T12:00:00Z'))
    .replaceAll('.', '')
}
export function capital(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
export function latest(h: Habit) {
  return h.plans[h.plans.length - 1]
}
export function elapsedMs(t: Timer) {
  return t.elapsed + (t.startedAt == null ? 0 : Math.max(Date.now() - t.startedAt, 0))
}
export function DigitalTime({ timer }: { timer: Timer }) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (timer.startedAt == null) return
    const interval = setInterval(() => tick((n) => n + 1), 500)
    return () => clearInterval(interval)
  }, [timer])
  const sec = Math.floor(elapsedMs(timer) / 1000)
  return (
    <span className="digital">
      {[Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60]
        .map((x) => String(x).padStart(2, '0'))
        .join(':')}
    </span>
  )
}
export function Spinner() {
  return <LoaderCircle size={18} className="spin" aria-hidden />
}
export function Modal({
  title,
  onClose,
  children,
  wide = false,
  busy = false,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
  busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    d.querySelector<HTMLInputElement>('input:not(:disabled, [type="hidden"])')?.focus({
      preventScroll: true,
    })
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      d.close()
      document.body.style.overflow = old
    }
  }, [])
  return (
    <dialog
      aria-labelledby="dialog-heading"
      className={wide ? 'modal wide' : 'modal'}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) {
          const r = ref.current.getBoundingClientRect()
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            onClose()
        }
      }}
    >
      <div className="modal-head">
        <h2 id="dialog-heading">{title}</h2>
        <button type="button" aria-label="Cerrar" className="icon-btn" onClick={onClose} disabled={busy}>
          <X size={21} />
        </button>
      </div>
      {children}
    </dialog>
  )
}

export function Popover({
  trigger,
  label,
  children,
  className = '',
  arrow = false,
  above = false,
}: {
  trigger: ReactNode
  label: string
  children: ReactNode
  className?: string
  arrow?: boolean
  above?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const [up, setUp] = useState(above)
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
        btn.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  return (
    <div ref={ref} className="popover">
      <button
        className={className || 'icon-btn'}
        ref={btn}
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => {
          const box = btn.current!.getBoundingClientRect()
          setUp(above || (box.bottom > innerHeight - 265 && box.top > 250))
          setOpen(!open)
        }}
      >
        {trigger}
        {arrow && <ChevronDown size={16} />}
      </button>
      {open && (
        <div className={'pop-list card' + (up ? ' up' : '')} onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  )
}
export function CheckLabel({ text, checked }: { text: string; checked: boolean }) {
  return (
    <>
      {text}
      {checked && <Check size={15} />}
    </>
  )
}
