type Panel = 'places' | 'controls'

// Modeless drawers leave the globe available. Only one is open at a time;
// Escape and close buttons restore focus to the matching toolbar button.
export class ExplorerPanels {
  private active: Panel | null = 'places'
  private controller = new AbortController()
  private root: Document
  private onOpen: (panel: Panel) => void
  constructor(root: Document, onOpen: (panel: Panel) => void) {
    this.root = root
    this.onOpen = onOpen
    const options = { signal: this.controller.signal }
    for (const panel of ['places', 'controls'] as const) {
      root.querySelector(`#open-${panel}`)!.addEventListener('click', () => this.show(this.active === panel ? null : panel, true), options)
    }
    root.querySelectorAll('[data-close-panel]').forEach(button => button.addEventListener('click', () => this.show(null, true), options))
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape' && this.active && !root.querySelector('dialog[open]')) {
        event.preventDefault()
        this.show(null, true)
      }
    }, options)
  }
  show(panel: Panel | null, focus = false) {
    const previous = this.active
    this.active = panel
    for (const name of ['places', 'controls'] as const) {
      this.root.querySelector<HTMLElement>(`#${name}-panel`)!.hidden = name !== panel
      this.root.querySelector(`#open-${name}`)!.setAttribute('aria-expanded', String(name === panel))
    }
    if (panel) this.onOpen(panel)
    if (focus) {
      const target = panel ? `#${panel}-panel [data-close-panel]` : previous ? `#open-${previous}` : '#open-places'
      this.root.querySelector<HTMLElement>(target)?.focus()
    }
  }
  dispose() { this.controller.abort() }
}
