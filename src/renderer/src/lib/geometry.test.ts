import { describe, expect, it } from 'vitest'
import { getMatchArrow, polygonToBBox, scaleBox, sortWordsForReadingOrder } from './geometry'
import type { OCRWord } from '../types/ocr'

describe('geometry helpers', () => {
  it('converts a polygon to a bounding box', () => {
    expect(
      polygonToBBox([
        [120, 80],
        [180, 75],
        [185, 110],
        [118, 115]
      ])
    ).toEqual({
      x: 118,
      y: 75,
      width: 67,
      height: 40
    })
  })

  it('scales boxes with independent axes', () => {
    expect(scaleBox({ x: 20, y: 10, width: 80, height: 30 }, 0.5, 2)).toEqual({
      x: 10,
      y: 20,
      width: 40,
      height: 60
    })
  })

  it('sorts words in reading order', () => {
    const words: OCRWord[] = [
      makeWord('b', 80, 40),
      makeWord('c', 10, 90),
      makeWord('a', 10, 42)
    ]

    expect(sortWordsForReadingOrder(words).map((word) => word.id)).toEqual(['a', 'b', 'c'])
  })
})

function makeWord(id: string, x: number, y: number): OCRWord {
  return {
    id,
    lineId: 'line',
    text: id,
    confidence: 1,
    bbox: { x, y, width: 20, height: 10 }
  }
}

describe('search result arrow', () => {
  it('waits for the image dimensions', () => {
    expect(getMatchArrow({ x: 0, y: 0, width: 10, height: 10 }, { width: 0, height: 0 }))
      .toBeNull()
  })

  it.each([
    [0, 0], [990, 0], [0, 790], [990, 790], [495, 395]
  ])('keeps the arrow shaft inside the image for a tiny box at %i, %i', (x, y) => {
    const arrow = getMatchArrow({ x, y, width: 10, height: 10 }, { width: 1000, height: 800 })!
    const radians = arrow.angle * Math.PI / 180
    const tailX = arrow.x + Math.cos(radians) * arrow.length
    const tailY = arrow.y + Math.sin(radians) * arrow.length
    expect(arrow.length).toBe(64)
    expect(tailX).toBeGreaterThanOrEqual(0)
    expect(tailX).toBeLessThanOrEqual(1000)
    expect(tailY).toBeGreaterThanOrEqual(0)
    expect(tailY).toBeLessThanOrEqual(800)
    expect(arrow.x < x || arrow.x > x + 10 || arrow.y < y || arrow.y > y + 10).toBe(true)
  })

  it('follows displayed box coordinates after resizing without shrinking the pointer', () => {
    const box = { x: 100, y: 100, width: 20, height: 10 }
    const original = getMatchArrow(box, { width: 1000, height: 800 })!
    const scaled = getMatchArrow(scaleBox(box, 0.5, 0.5), { width: 500, height: 400 })!
    expect(scaled).toMatchObject({ x: 64, y: 52.5, angle: 0, length: original.length })
  })

  it('points inside a box that fills the entire image', () => {
    expect(getMatchArrow({ x: 0, y: 0, width: 200, height: 80 }, { width: 200, height: 80 }))
      .toEqual({ x: 100, y: 40, angle: 0, length: 64 })
  })
})
