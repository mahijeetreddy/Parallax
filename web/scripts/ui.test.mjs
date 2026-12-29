import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import axe from 'axe-core'
import { createIcons, Compass, MapPin, SlidersHorizontal, CircleHelp, X, Camera, Globe, Square } from 'lucide'
import { explorerShell } from '../src/ui/shell.ts'
import { ExplorerPanels } from '../src/ui/panels.ts'

function setup(t) {
  const dom = new JSDOM(`<!doctype html><html lang="en"><head><title>Parallax</title></head><body>${explorerShell([{ name: 'Paris', detail: 'Champ de Mars' }])}</body></html>`, { runScripts: 'outside-only', pretendToBeVisual: true })
  const original = { document: globalThis.document, AbortController: globalThis.AbortController }
  globalThis.document = dom.window.document
  globalThis.AbortController = dom.window.AbortController
  createIcons({ icons: { Compass, MapPin, SlidersHorizontal, CircleHelp, X, Camera, Globe, Square }, attrs: { 'aria-hidden': 'true', focusable: 'false' } })
  const opened = []
  const panels = new ExplorerPanels(dom.window.document, name => opened.push(name))
  t.after(() => { panels.dispose(); dom.window.close(); Object.assign(globalThis, original) })
  return { window: dom.window, document: dom.window.document, panels, opened }
}

test('drawers show one panel at a time and expose their state to assistive technology', t => {
  const { document: d, opened } = setup(t)
  assert.equal(d.querySelector('#guide').open, false, 'no forced introductory dialog')
  assert.equal(d.querySelector('#controls-panel').hidden, true)
  d.querySelector('#open-controls').click()
  assert.equal(d.querySelector('#places-panel').hidden, true)
  assert.equal(d.querySelector('#controls-panel').hidden, false)
  assert.equal(d.querySelector('#open-controls').getAttribute('aria-expanded'), 'true')
  assert.equal(d.querySelector('#open-places').getAttribute('aria-expanded'), 'false')
  assert.equal(d.activeElement.getAttribute('aria-label'), 'Close controls')
  assert.deepEqual(opened, ['controls'])
})

test('Escape and close controls return focus, but Escape in a dialog leaves drawers alone', t => {
  const { document: d, window, panels } = setup(t)
  panels.show('controls', true)
  const guide = d.querySelector('#guide')
  guide.setAttribute('open', '')
  d.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.equal(d.querySelector('#controls-panel').hidden, false)
  guide.removeAttribute('open')
  d.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.equal(d.querySelector('#controls-panel').hidden, true)
  assert.equal(d.activeElement.id, 'open-controls')
  panels.show('places', true)
  d.querySelector('#places-panel [data-close-panel]').click()
  assert.equal(d.activeElement.id, 'open-places')
})

test('camera setup is optional and Stop walking lives outside collapsible panels', t => {
  const { document: d, panels } = setup(t)
  panels.show(null)
  const stop = d.querySelector('#stop-walking')
  stop.hidden = false
  stop.disabled = false
  assert.equal(stop.closest('.drawer'), null)
  assert.ok(stop.closest('nav[aria-label="Movement controls"]'))
  const cameraStop = d.querySelector('#quick-stop-camera')
  assert.equal(cameraStop.closest('.drawer'), null)
  assert.ok(cameraStop.closest('nav[aria-label="Movement controls"]'))
  assert.ok(d.querySelector('#use-keyboard'))
  assert.ok(d.querySelector('#setup-camera'))
  for (const svg of d.querySelectorAll('svg')) assert.equal(svg.getAttribute('aria-hidden'), 'true')
})

test('axe reports no detectable WCAG A/AA violations in the explorer UI states', async t => {
  const { document: d, window, panels } = setup(t)
  // Canvas is not rendered in jsdom; axe probes for this optional capability.
  window.HTMLCanvasElement.prototype.getContext = () => null
  window.eval(axe.source)
  // jsdom does not render WebGL/layout. Colour contrast is checked separately
  // below for our opaque theme pairs, not presented as a rendered-page audit.
  const options = { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, rules: { 'color-contrast': { enabled: false } } }
  for (const state of ['places', 'controls', 'ground', 'help', 'error']) {
    panels.show(state === 'places' || state === 'controls' ? state : null)
    d.querySelector('#next-step').hidden = state !== 'ground'
    d.querySelector('#error').hidden = state !== 'error'
    if (state === 'help') d.querySelector('#guide').setAttribute('open', '')
    else d.querySelector('#guide').removeAttribute('open')
    const result = await window.axe.run(d, options)
    assert.equal(result.violations.length, 0, `${state}: ${JSON.stringify(result.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) })))}`)
  }
})

test('primary theme text pairs exceed 4.5:1 contrast', async () => {
  const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8')
  function luminance(hex) {
    const rgb = hex.match(/\w\w/g).map(n => parseInt(n, 16) / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4)
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722
  }
  for (const [fg, bg] of [['f0f5ef', '142229'], ['b7c8cd', '142229'], ['b7c8cd', '1c2e35'], ['182512', 'd0efae'], ['ffe1b9', '463323']]) {
    assert.ok(css.includes(`#${fg}`) && css.includes(`#${bg}`), 'checked colour pair exists in theme')
    const values = [luminance(fg), luminance(bg)].sort((a, b) => b - a)
    assert.ok((values[0] + .05) / (values[1] + .05) >= 4.5, `${fg} on ${bg}`)
  }
})

test('place labels render markup as text', () => {
  const name = '<img src=x onerror=alert(1)>'
  const detail = '</small><script>alert(1)</script>&'
  const dom = new JSDOM(explorerShell([{ name, detail }]))
  const place = dom.window.document.querySelector('.place')
  assert.equal(place.querySelector('strong').textContent, name)
  assert.equal(place.querySelector('small').textContent, detail)
  assert.equal(place.querySelector('img, script'), null)
  dom.window.close()
})
