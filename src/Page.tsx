import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import type { Rect, Token } from './details'
import type { PageSize } from './redact'

interface Props {
  size: PageSize
  number: number
  zoom: number
  render: (page: number, scale: number) => Promise<Blob>
  drawing: boolean
  onTap?: (x: number, y: number, unitsPerPixel: number) => void
  onDraw: (box: Rect) => void
  children?: ReactNode
}

export const place = ([x0, y0, x1, y1]: Rect, { width, height }: PageSize) => ({
  left: `${(x0 / width) * 100}%`, top: `${(y0 / height) * 100}%`, width: `${((x1 - x0) / width) * 100}%`, height: `${((y1 - y0) / height) * 100}%`,
})

/** The token at a point, or the closest one that a finger could have meant. */
export function tokenAt(tokens: Token[], x: number, y: number, reach: number): Token | undefined {
  const distance = ({ box: [x0, y0, x1, y1] }: Token) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1))
  // Text can stand inside a picture, so the smaller one wins.
  const area = ({ box: [x0, y0, x1, y1] }: Token) => (x1 - x0) * (y1 - y0)
  const closest = tokens.toSorted((a, b) => distance(a) - distance(b) || area(a) - area(b))[0]
  return closest && distance(closest) <= reach ? closest : undefined
}

/** One page of a PDF. Draws it only while it is close to the screen, so a long document does not fill the memory. */
export function Page({ size, number, zoom, render, drawing, onTap, onDraw, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [image, setImage] = useState<{ url: string; from: Props['render'] }>()
  const [draft, setDraft] = useState<Rect>()
  const start = useRef<[number, number]>(null)
  /** The browser also sends a click after a drag. */
  const ignoreClick = useRef(false)

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      setNear(entry.isIntersecting)
      if (!entry.isIntersecting) setImage(undefined)
    }, { rootMargin: '100%' })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])

  // A sharper picture replaces the old one when it is ready. A picture of another document never stays,
  // because the original would then look like the finished copy.
  const url = image?.from === render ? image.url : undefined
  useEffect(() => () => URL.revokeObjectURL(image?.url ?? ''), [image])

  // Sharp steps only, so a pinch does not draw the page again for each small change.
  const detail = zoom > 2 ? 3 : zoom > 1 ? 2 : 1
  useEffect(() => {
    if (!near) return
    let current = true
    const pixels = Math.min(ref.current!.clientWidth / zoom * detail * window.devicePixelRatio, 3000)
    render(number, pixels / size.width).then(
      (blob) => current && setImage({ url: URL.createObjectURL(blob), from: render }),
      () => current && setImage({ url: '', from: render }),
    )
    return () => {
      current = false
    }
    // zoom only matters through detail
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, detail, number, render, size.width])

  function point(e: { clientX: number; clientY: number }): [number, number] {
    const rect = ref.current!.getBoundingClientRect()
    const inside = (value: number, max: number) => Math.min(Math.max(value, 0), 1) * max
    return [inside((e.clientX - rect.left) / rect.width, size.width), inside((e.clientY - rect.top) / rect.height, size.height)]
  }
  function boxTo(e: PointerEvent): Rect {
    const [x, y] = point(e)
    const [x0, y0] = start.current!
    return [Math.min(x, x0), Math.min(y, y0), Math.max(x, x0), Math.max(y, y0)]
  }

  return (
    <div
      ref={ref}
      data-page={number}
      onClick={(e) => !drawing && !ignoreClick.current && onTap?.(...point(e), size.width / ref.current!.clientWidth)}
      onPointerDown={(e) => {
        ignoreClick.current = drawing
        if (!drawing) return
        ref.current!.setPointerCapture(e.pointerId)
        start.current = point(e)
      }}
      onPointerMove={(e) => start.current && setDraft(boxTo(e))}
      onPointerUp={(e) => {
        if (!start.current) return
        const box = boxTo(e)
        start.current = null
        setDraft(undefined)
        if (box[2] - box[0] > 3 && box[3] - box[1] > 3) onDraw(box)
      }}
      onPointerCancel={() => {
        start.current = null
        setDraft(undefined)
      }}
      className={`relative bg-white rounded-sm ${drawing ? 'touch-none cursor-crosshair' : ''}`}
      style={{ aspectRatio: `${size.width} / ${size.height}` }}
    >
      {url === '' && <p className="absolute inset-0 grid place-content-center text-sm text-black">This page could not be drawn.</p>}
      {near && url && <img src={url} alt={`Page ${number + 1}`} draggable={false} className="absolute inset-0 w-full h-full select-none" />}
      {children}
      {draft && <div className="absolute bg-black/80" style={place(draft, size)} />}
    </div>
  )
}
