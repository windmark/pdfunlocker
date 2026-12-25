import { useEffect, useLayoutEffect, useRef, type ReactNode, type TouchEvent, type TouchList } from 'react'

interface Props {
  zoom: number
  onZoom: (zoom: number) => void
  /** Scrolls to the first element with data-current when this changes. */
  target?: string
  children: ReactNode
}

const distance = (touches: TouchList) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)

/** Scrolls and zooms the pages. The browser's own zoom would also move the controls off the screen. */
export function ZoomArea({ zoom, onZoom, target, children }: Props) {
  const area = useRef<HTMLDivElement>(null)
  const pinch = useRef<{ distance: number; zoom: number }>(null)
  /** The point on the screen that stays in place, and its position in the content from 0 to 1. */
  const focus = useRef<{ x: number; y: number; left: number; top: number }>(null)
  const lastZoom = useRef(zoom)

  function hold(x: number, y: number) {
    const el = area.current!
    focus.current = { x, y, left: (el.scrollLeft + x) / el.scrollWidth, top: (el.scrollTop + y) / el.scrollHeight }
  }

  useLayoutEffect(() => {
    if (lastZoom.current === zoom) return
    lastZoom.current = zoom
    const el = area.current!
    const { x, y, left, top } = focus.current ?? { x: el.clientWidth / 2, y: 0, left: 0.5, top: el.scrollTop / el.scrollHeight }
    el.scrollLeft = left * el.scrollWidth - x
    el.scrollTop = top * el.scrollHeight - y
  }, [zoom])

  useEffect(() => {
    if (target) area.current!.querySelector('[data-current]')?.scrollIntoView?.({ block: 'center', inline: 'center' })
  }, [target])

  function onTouchStart(e: TouchEvent) {
    if (e.touches.length !== 2) return
    pinch.current = { distance: distance(e.touches), zoom }
    const rect = area.current!.getBoundingClientRect()
    hold((e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left, (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top)
  }

  return (
    <div
      ref={area}
      onScroll={() => !pinch.current && (focus.current = null)}
      onTouchStart={onTouchStart}
      onTouchMove={(e) => {
        if (pinch.current && e.touches.length === 2) onZoom(Math.min(Math.max((pinch.current.zoom * distance(e.touches)) / pinch.current.distance, 1), 4))
      }}
      onTouchEnd={() => (pinch.current = null)}
      className="flex-1 min-h-0 overflow-auto overscroll-contain bg-secondary/60 [touch-action:pan-x_pan-y]"
    >
      <div className="mx-auto p-3 space-y-3" style={{ width: `${zoom * 100}%`, maxWidth: `${zoom * 800}px` }}>{children}</div>
    </div>
  )
}
