import { useEffect, useMemo, useRef, useState } from 'react'
import { getMatchArrow, scaleBox, sortWordsForReadingOrder } from '../lib/geometry'
import type { Messages } from '../lib/i18n'
import type { OCRResponse, ScreenshotPayload } from '../types/ocr'

type ScreenshotViewerProps = {
  screenshot: ScreenshotPayload | null
  ocr: OCRResponse | null
  matchedIds: string[]
  activeWordId: string | null
  isSearching: boolean
  showMatchArrow: boolean
  messages: Messages
}

type DisplaySize = {
  width: number
  height: number
}

export function ScreenshotViewer({
  screenshot,
  ocr,
  matchedIds,
  activeWordId,
  isSearching,
  showMatchArrow,
  messages
}: ScreenshotViewerProps): JSX.Element {
  const imageRef = useRef<HTMLImageElement | null>(null)
  const [displaySize, setDisplaySize] = useState<DisplaySize>({ width: 0, height: 0 })
  const matchedSet = useMemo(() => new Set(matchedIds), [matchedIds])
  const words = useMemo(() => sortWordsForReadingOrder(ocr?.words ?? []), [ocr])

  useEffect(() => {
    const image = imageRef.current
    if (!image) {
      return
    }

    const updateSize = (): void => {
      const rect = image.getBoundingClientRect()
      setDisplaySize({ width: rect.width, height: rect.height })
    }

    updateSize()

    const resizeObserver = new ResizeObserver(updateSize)
    resizeObserver.observe(image)

    return () => resizeObserver.disconnect()
  }, [screenshot?.dataUrl])

  useEffect(() => {
    if (!activeWordId) {
      return
    }

    const element = document.querySelector(`[data-word-id="${activeWordId}"]`)
    element?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
      inline: 'center'
    })
  }, [activeWordId])

  if (!screenshot) {
    return (
      <div className="empty-view">
        <div className="empty-title">{messages.emptyTitle}</div>
        <div className="empty-copy">{messages.emptyCopy}</div>
      </div>
    )
  }

  const scaleX = displaySize.width > 0 ? displaySize.width / screenshot.width : 1
  const scaleY = displaySize.height > 0 ? displaySize.height / screenshot.height : 1
  const visibleBoxes = isSearching
    ? words.filter((word) => matchedSet.has(word.id))
    : (ocr?.lines ?? [])
  const activeWord = isSearching && showMatchArrow
    ? words.find((word) => word.id === activeWordId && matchedSet.has(word.id))
    : undefined
  const arrow = activeWord
    ? getMatchArrow(scaleBox(activeWord.bbox, scaleX, scaleY), displaySize)
    : null

  return (
    <div className="viewer-scroll">
      <div className="image-stack">
        <img
          ref={imageRef}
          className="screenshot-image"
          src={screenshot.dataUrl}
          alt={messages.screenshotAlt}
          draggable={false}
        />

        {ocr ? (
          <svg
            className="box-layer"
            width={displaySize.width}
            height={displaySize.height}
            aria-hidden="true"
          >
            {visibleBoxes.map((item) => {
              const box = scaleBox(item.bbox, scaleX, scaleY)
              return (
                <rect
                  key={item.id}
                  x={box.x}
                  y={box.y}
                  width={box.width}
                  height={box.height}
                  fill="none"
                  stroke="rgba(220, 38, 38, 0.95)"
                  strokeWidth="1.5"
                  vectorEffect="non-scaling-stroke"
                />
              )
            })}
          </svg>
        ) : null}

        {ocr ? (
          <div className="highlight-layer" aria-hidden="true">
            {words.map((word) => {
              if (!matchedSet.has(word.id)) {
                return null
              }

              const box = scaleBox(word.bbox, scaleX, scaleY)
              const isActive = word.id === activeWordId
              return (
                <div
                  key={word.id}
                  className={isActive ? 'word-highlight active' : 'word-highlight'}
                  style={{
                    left: box.x,
                    top: box.y,
                    width: box.width,
                    height: box.height
                  }}
                />
              )
            })}
          </div>
        ) : null}

        {ocr ? (
          <div className="text-layer">
            {words.map((word) => {
              const box = scaleBox(word.bbox, scaleX, scaleY)
              const fontSize = Math.max(4, box.height * 0.82)
              return (
                <span
                  key={word.id}
                  data-word-id={word.id}
                  className="ocr-word"
                  title={`${word.text} (${Math.round(word.confidence * 100)}%)`}
                  style={{
                    left: box.x,
                    top: box.y,
                    width: box.width,
                    height: box.height,
                    fontSize,
                    lineHeight: `${Math.max(4, box.height)}px`
                  }}
                >
                  {word.text}
                </span>
              )
            })}
          </div>
        ) : null}

        {arrow ? (
          <svg
            className="arrow-layer"
            width={displaySize.width}
            height={displaySize.height}
            aria-hidden="true"
          >
            <g transform={`translate(${arrow.x} ${arrow.y}) rotate(${arrow.angle})`}>
              <path
                d={`M ${arrow.length} 0 H 0 M 10 -7 L 0 0 L 10 7`}
                className="match-arrow-outline"
              />
              <path
                d={`M ${arrow.length} 0 H 0 M 10 -7 L 0 0 L 10 7`}
                className="match-arrow"
              />
            </g>
          </svg>
        ) : null}
      </div>
    </div>
  )
}
