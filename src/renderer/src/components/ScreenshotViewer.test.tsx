import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ScreenshotViewer } from './ScreenshotViewer'
import { getMessages } from '../lib/i18n'
import type { OCRResponse } from '../types/ocr'

// Provide measured image dimensions without a browser layout engine.
vi.mock('react', async (importOriginal) => {
  const react = await importOriginal<typeof import('react')>()
  return { ...react, useState: () => [{ width: 1000, height: 800 }, vi.fn()] }
})

const ocr: OCRResponse = {
  image: { width: 1000, height: 800 },
  lines: [{
    id: 'line', text: 'find other find', confidence: 1,
    bbox: { x: 10, y: 20, width: 300, height: 10 }, wordIds: ['a', 'b', 'c']
  }],
  words: ['find', 'other', 'find'].map((text, index) => ({
    id: ['a', 'b', 'c'][index], lineId: 'line', text, confidence: 1,
    bbox: { x: 10 + index * 100, y: 20, width: 30, height: 10 }
  }))
}

function render(overrides: Partial<Parameters<typeof ScreenshotViewer>[0]> = {}): string {
  return renderToStaticMarkup(<ScreenshotViewer
    screenshot={{ dataUrl: 'data:image/png;base64,', width: 1000, height: 800, displayId: 'test' }}
    ocr={ocr}
    matchedIds={['a', 'c']}
    activeWordId="a"
    isSearching
    showMatchArrow={false}
    messages={getMessages('en')}
    {...overrides}
  />)
}

describe('search overlays', () => {
  it('replaces the full-line red box with only matching word boxes', () => {
    const html = render()
    expect(html.match(/<rect /g)).toHaveLength(2)
    expect(html).toContain('<rect x="10" y="20" width="30"')
    expect(html).toContain('<rect x="210" y="20" width="30"')
    expect(html).not.toContain('<rect x="110"')
    // Unmatched text remains selectable and copyable.
    expect(html).toContain('data-word-id="b"')
  })

  it('restores line boxes when the search is cleared', () => {
    const html = render({ isSearching: false, matchedIds: [], activeWordId: null })
    expect(html.match(/<rect /g)).toHaveLength(1)
    expect(html).toContain('<rect x="10" y="20" width="300"')
    expect(html).not.toContain('arrow-layer')
  })

  it('hides all boxes and the arrow when there are no results', () => {
    const html = render({ matchedIds: [], activeWordId: null, showMatchArrow: true })
    expect(html).not.toContain('<rect ')
    expect(html).not.toContain('arrow-layer')
  })

  it('shows one arrow for the selected result and moves it when selection changes', () => {
    const first = render({ showMatchArrow: true })
    const second = render({ showMatchArrow: true, activeWordId: 'c' })
    expect(first.match(/class="arrow-layer"/g)).toHaveLength(1)
    expect(first).toContain('translate(44 25) rotate(0)')
    expect(second).toContain('translate(225 34) rotate(90)')
    expect(second).not.toContain('translate(44 25)')
  })

  it('hides the arrow when disabled, searching ends, or selection is stale', () => {
    expect(render()).not.toContain('arrow-layer')
    expect(render({ isSearching: false, showMatchArrow: true })).not.toContain('arrow-layer')
    expect(render({ activeWordId: 'b', showMatchArrow: true })).not.toContain('arrow-layer')
  })
})
