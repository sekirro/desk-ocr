// Exercise the built renderer and real sandboxed preload in an isolated Electron window.
// Only image acquisition and OCR responses are fixtures; controls and layout are real.
const electron = require('electron')
const { resolve, join } = require('node:path')
const { mkdirSync, writeFileSync } = require('node:fs')
const assert = require('node:assert/strict')

if (typeof electron === 'string') {
  const { spawn } = require('node:child_process')
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(electron, [__filename], { env, stdio: 'inherit', windowsHide: true })
  child.on('error', (error) => { console.error(error); process.exitCode = 1 })
  child.on('exit', (code, signal) => {
    if (code !== 0) console.error(`Electron UI test exited with code ${code}, signal ${signal ?? 'none'}`)
    process.exitCode = code === 0 ? 0 : 1
  })
} else {
  const { app, BrowserWindow, ipcMain, nativeImage, session } = electron
  const projectRoot = resolve(__dirname, '..')
  const outputRoot = join(projectRoot, 'release', 'ui-test')
  mkdirSync(outputRoot, { recursive: true })
  app.setPath('userData', join(outputRoot, 'profile'))
  app.disableHardwareAcceleration()

  let window
  const passed = []
  const failures = []
  const width = 3200
  const height = 1800
  const words = [
    { id: 'top', text: 'needle top', bbox: { x: 8, y: 8, width: 80, height: 16 } },
    { id: 'other', text: 'unrelated', bbox: { x: 600, y: 400, width: 120, height: 20 } },
    { id: 'bottom', text: 'needle bottom', bbox: { x: 3080, y: 1760, width: 110, height: 16 } }
  ].map((word) => ({ ...word, confidence: 0.99, lineId: `line-${word.id}` }))
  const ocr = {
    image: { width, height }, words,
    lines: words.map((word) => ({ ...word, id: word.lineId, wordIds: [word.id] }))
  }

  const evaluate = (fn, ...args) => window.webContents.executeJavaScript(
    `(${fn.toString()})(...${JSON.stringify(args)})`
  )

  async function waitFor(fn, description) {
    const deadline = Date.now() + 10_000
    while (Date.now() < deadline) {
      if (await evaluate(fn)) return
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    throw new Error(`Timed out: ${description}`)
  }

  async function search(query) {
    await evaluate((value) => {
      const input = document.querySelector('#ocr-search')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }, query)
  }

  async function click(selector) {
    await evaluate((value) => document.querySelector(value).click(), selector)
  }

  function pass(description) { passed.push(description); console.log(`PASS: ${description}`) }

  async function checkArrow() {
    const state = await evaluate(() => {
      const arrow = document.querySelector('.arrow-layer g')
      const box = document.querySelector('.word-highlight.active')
      const image = document.querySelector('.screenshot-image')
      const transform = arrow.transform.baseVal.consolidate().matrix
      return {
        x: transform.e, y: transform.f,
        box: { x: parseFloat(box.style.left), y: parseFloat(box.style.top),
          width: parseFloat(box.style.width), height: parseFloat(box.style.height) },
        width: image.getBoundingClientRect().width,
        pointerEvents: getComputedStyle(document.querySelector('.arrow-layer')).pointerEvents,
        transform: arrow.getAttribute('transform'),
        arrows: document.querySelectorAll('.arrow-layer').length
      }
    })
    const box = state.box
    const dx = Math.max(box.x - state.x, 0, state.x - box.x - box.width)
    const dy = Math.max(box.y - state.y, 0, state.y - box.y - box.height)
    assert(Math.abs(Math.hypot(dx, dy) - 4) < 0.5, 'Arrow tip must be next to selected box')
    assert.equal(state.arrows, 1)
    assert.equal(state.pointerEvents, 'none')
    return state
  }

  app.whenReady().then(async () => {
    try {
      const dataUrl = nativeImage.createFromBitmap(Buffer.alloc(width * height * 4, 255),
        { width, height }).toDataURL()
      ipcMain.handle('open-image', () => ({ dataUrl, width, height, displayId: 'fixture' }))
      const testSession = session.fromPartition('desk-ocr-ui-test')
      await testSession.protocol.handle('http', (request) => {
        if (request.url !== 'http://127.0.0.1:8787/ocr') {
          return new Response('Unexpected request', { status: 404 })
        }
        return new Response(JSON.stringify(ocr), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        })
      })
      window = new BrowserWindow({
        width: 1320, height: 860, show: false,
        webPreferences: {
          preload: join(projectRoot, 'out', 'preload', 'index.cjs'),
          nodeIntegration: false, contextIsolation: true, sandbox: true,
          session: testSession, backgroundThrottling: false
        }
      })
      window.webContents.on('render-process-gone', (_event, details) => failures.push(details.reason))
      await window.loadFile(join(projectRoot, 'out', 'renderer', 'index.html'))
      await waitFor(() => Boolean(document.querySelector('#ocr-search')), 'search field ready')
      assert.equal(await evaluate(() => document.querySelector('[role="switch"]').checked), false)
      await click('.toolbar-actions .secondary-button:not(.settings-trigger)')
      await waitFor(() => document.querySelectorAll('.box-layer rect').length === 3, 'image and OCR ready')
      pass('Image import through sandboxed preload; all three boxes visible; arrow off by default')

      await search('needle')
      await waitFor(() => document.querySelectorAll('.box-layer rect').length === 2 &&
        document.querySelectorAll('.match-item').length === 2, 'filter matches')
      assert.equal(await evaluate(() => document.querySelectorAll('.ocr-word').length), 3)
      pass('Search hides unrelated red boxes while retaining selectable text')

      await click('[role="switch"]')
      await waitFor(() => Boolean(document.querySelector('.arrow-layer')), 'enable arrow')
      const first = await checkArrow()
      await click('.match-item:nth-child(2)')
      await waitFor(() => document.querySelector('.match-item:nth-child(2)').getAttribute('aria-current') === 'true', 'select second match')
      const second = await checkArrow()
      assert.notEqual(first.transform, second.transform)
      pass('Exactly one arrow follows clicked tiny results at opposite image corners')

      await click('.search-actions button:last-child')
      await waitFor(() => document.querySelector('.match-item:first-child').getAttribute('aria-current') === 'true', 'next wraps')
      await checkArrow()
      await evaluate(() => document.querySelector('#ocr-search').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true })
      ))
      await waitFor(() => document.querySelector('.match-item:nth-child(2)').getAttribute('aria-current') === 'true', 'shift-enter previous')
      await checkArrow()
      pass('Next-result wrap and Shift+Enter move selection and arrow')

      window.setSize(1000, 740)
      await waitFor(() => document.querySelector('.screenshot-image').getBoundingClientRect().width < 700, 'resize image')
      // Allow ResizeObserver and React to commit updated overlay coordinates.
      await new Promise((resolve) => setTimeout(resolve, 150))
      const resized = await checkArrow()
      assert(resized.width < second.width)
      assert.notEqual(resized.transform, second.transform)
      writeFileSync(join(outputRoot, 'search-arrow.png'), (await window.webContents.capturePage()).toPNG())
      pass('Arrow follows scaled image after window resize and does not intercept text selection')

      await click('[role="switch"]')
      await waitFor(() => !document.querySelector('.arrow-layer'), 'disable arrow')
      await click('[role="switch"]')
      await search('no-match')
      await waitFor(() => !document.querySelector('.box-layer rect') && !document.querySelector('.arrow-layer'), 'no results')
      pass('Arrow toggle works; no results hides all boxes and arrow')

      await search('')
      await waitFor(() => document.querySelectorAll('.box-layer rect').length === 3, 'clear search')
      assert.equal(await evaluate(() => Boolean(document.querySelector('.arrow-layer'))), false)
      await search('   ')
      assert.equal(await evaluate(() => document.querySelectorAll('.box-layer rect').length), 3)
      await search('needle')
      await waitFor(() => Boolean(document.querySelector('.arrow-layer')), 'search again')
      await click('.toolbar-actions .secondary-button:not(.settings-trigger)')
      await waitFor(() => document.querySelector('#ocr-search').value === '' &&
        document.querySelectorAll('.box-layer rect').length === 3, 'replace image')
      assert.equal(await evaluate(() => Boolean(document.querySelector('.arrow-layer'))), false)
      pass('Clearing, whitespace, and importing another image reset overlays correctly')
      assert.deepEqual(failures, [])
    } catch (error) {
      failures.push(error.stack ?? String(error))
      console.error(error)
    } finally {
      writeFileSync(join(outputRoot, 'results.json'), JSON.stringify({
        passed, failures, fixtureOCR: true, timestamp: new Date().toISOString()
      }, null, 2))
      window?.destroy()
      app.exit(failures.length ? 1 : 0)
    }
  }).catch((error) => { console.error(error); app.exit(1) })
}
