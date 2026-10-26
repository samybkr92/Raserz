// Spatial focus navigation over [data-nav] elements: works for any layout with D-pad/arrow keys.
export class Focus {
  private current: HTMLElement | null = null;
  constructor(private root: HTMLElement) {}

  private items(): HTMLElement[] {
    return Array.from(this.root.querySelectorAll<HTMLElement>('[data-nav]')).filter((el) => !el.hidden && el.offsetParent !== null && !el.closest('[hidden]'));
  }

  reset(prefer?: string): void {
    const items = this.items();
    const pick = (prefer && this.root.querySelector<HTMLElement>(prefer)) || items.find((e) => e.classList.contains('primary')) || items[0];
    this.set(pick ?? null);
  }

  set(el: HTMLElement | null): void {
    this.current?.classList.remove('focused');
    this.current = el;
    if (el) { el.classList.add('focused'); el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    // Text fields take keyboard focus when navigated to; anything else releases it.
    if (el instanceof HTMLInputElement) el.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  }

  get el(): HTMLElement | null {
    return this.current && this.root.contains(this.current) ? this.current : null;
  }

  move(dir: 'up' | 'down' | 'left' | 'right'): boolean {
    const items = this.items();
    if (!this.el) { this.reset(); return true; }
    const a = this.el.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best: HTMLElement | null = null, bestScore = Infinity;
    for (const el of items) {
      if (el === this.el) continue;
      const b = el.getBoundingClientRect();
      const bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const dx = bx - ax, dy = by - ay;
      const along = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy;
      const across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
      if (along <= 4) continue;
      const score = along + across * 2.2;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) { this.set(best); return true; }
    return false;
  }

  hover(el: HTMLElement): void {
    if (el !== this.current) this.set(el);
  }
}
