import { useEffect, useRef, type ReactNode } from 'react'

export interface MenuItem {
  label: string
  onClick: () => void
  disabled?: boolean
  /** Tooltip, such as why it's disabled. */
  title?: string
  danger?: boolean
}

export interface MenuState {
  x: number
  y: number
  items: MenuItem[]
}

export default function ContextMenu({ menu, onClose }: { menu: MenuState; onClose: () => void }): ReactNode {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const close = (e: Event): void => {
      if (e instanceof MouseEvent && ref.current?.contains(e.target as globalThis.Node)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    window.addEventListener('wheel', close, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
      window.removeEventListener('wheel', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  // Keep the menu on screen.
  const x = Math.min(menu.x, window.innerWidth - 200)
  const y = Math.min(menu.y, window.innerHeight - menu.items.length * 28 - 12)

  return (
    <div className="context-menu" ref={ref} style={{ left: x, top: y }} onContextMenu={(e) => e.preventDefault()}>
      {menu.items.map((item) => (
        <button
          key={item.label}
          className={item.danger ? 'danger' : undefined}
          disabled={item.disabled}
          title={item.title}
          onClick={() => {
            onClose()
            item.onClick()
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
