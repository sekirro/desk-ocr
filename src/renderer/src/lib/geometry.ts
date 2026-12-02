import type { Box, OCRWord, Polygon } from '../types/ocr'

export function polygonToBBox(points: Polygon): Box {
  const xs = points.map((point) => point[0])
  const ys = points.map((point) => point[1])

  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys)
  }
}

export function scaleBox(box: Box, scaleX: number, scaleY: number): Box {
  return {
    x: box.x * scaleX,
    y: box.y * scaleY,
    width: box.width * scaleX,
    height: box.height * scaleY
  }
}

export function sortWordsForReadingOrder(words: OCRWord[]): OCRWord[] {
  return [...words].sort((a, b) => {
    const yDelta = a.bbox.y - b.bbox.y
    if (Math.abs(yDelta) > 8) {
      return yDelta
    }
    return a.bbox.x - b.bbox.x
  })
}

type MatchArrow = { x: number; y: number; angle: number; length: number }

// Use displayed pixels to keep the arrow readable on downscaled screenshots.
export function getMatchArrow(
  box: Box,
  viewport: { width: number; height: number }
): MatchArrow | null {
  if (viewport.width <= 0 || viewport.height <= 0) {
    return null
  }

  const centerX = box.x + box.width / 2
  const centerY = box.y + box.height / 2
  const candidates = [
    { x: box.x - 4, y: centerY, angle: 180, room: box.x - 4 },
    {
      x: box.x + box.width + 4, y: centerY, angle: 0,
      room: viewport.width - box.x - box.width - 4
    },
    { x: centerX, y: box.y - 4, angle: 270, room: box.y - 4 },
    {
      x: centerX, y: box.y + box.height + 4, angle: 90,
      room: viewport.height - box.y - box.height - 4
    }
  ]
  const best = candidates.reduce((a, b) => b.room > a.room ? b : a)

  // If a box fills the image, point inside it instead of clipping the arrow outside.
  if (best.room < 28) {
    return {
      x: centerX,
      y: centerY,
      angle: centerX > viewport.width / 2 ? 180 : 0,
      length: Math.min(64, Math.max(12, viewport.width / 2 - 8))
    }
  }

  return { x: best.x, y: best.y, angle: best.angle, length: Math.min(64, best.room - 8) }
}
