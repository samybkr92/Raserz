import type { NavAction } from './input';

export type ScreenName = 'title' | 'driver' | 'track' | 'howto' | 'install' | 'pause' | 'results';

/** DOM menu screens with focus navigation that works the same for mouse, touch, keyboard and gamepad. */
export class Menu {
  private readonly screens = new Map<ScreenName, HTMLElement>();
  current: ScreenName | null = null;
  private focusIndex = 0;
  onAction: (action: string, el: HTMLElement) => void = () => {};
  onBack: (screen: ScreenName) => void = () => {};
  onMove: () => void = () => {};

  constructor() {
    document.querySelectorAll<HTMLElement>('#menus .screen').forEach((el) => {
      this.screens.set(el.dataset.screen as ScreenName, el);
    });
    document.getElementById('menus')!.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-nav]');
      if (!el || !this.current) return;
      const items = this.items();
      const i = items.indexOf(el);
      if (i >= 0) this.focus(i);
      this.activate(el);
    });
    document.getElementById('menus')!.addEventListener('pointerover', (e) => {
      if ((e as PointerEvent).pointerType !== 'mouse') return;
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-nav]');
      if (!el) return;
      const i = this.items().indexOf(el);
      if (i >= 0 && i !== this.focusIndex) this.focus(i);
    });
  }

  screen(name: ScreenName): HTMLElement {
    return this.screens.get(name)!;
  }

  show(name: ScreenName | null, dim = false, focus = 0): void {
    for (const [n, el] of this.screens) {
      el.classList.toggle('active', n === name);
      el.classList.toggle('dim', n === name && dim);
    }
    this.current = name;
    if (name) this.focus(focus);
  }

  private items(): HTMLElement[] {
    if (!this.current) return [];
    return Array.from(this.screen(this.current).querySelectorAll<HTMLElement>('[data-nav]')).filter((el) => !el.hidden);
  }

  focus(i: number): void {
    const items = this.items();
    if (items.length === 0) return;
    this.focusIndex = Math.max(0, Math.min(items.length - 1, i));
    items.forEach((el, j) => el.classList.toggle('focused', j === this.focusIndex));
    items[this.focusIndex].scrollIntoView?.({ block: 'nearest' });
  }

  focusElement(el: HTMLElement): void {
    const i = this.items().indexOf(el);
    if (i >= 0) this.focus(i);
  }

  private activate(el: HTMLElement): void {
    const action = el.dataset.action;
    if (action === 'back' && this.current) this.onBack(this.current);
    else if (action) this.onAction(action, el);
  }

  nav(a: NavAction): boolean {
    if (!this.current) return false;
    const items = this.items();
    if (items.length === 0) return false;
    const cur = items[this.focusIndex];
    const cols = Number(this.screen(this.current).dataset.cols ?? 1);
    const isCard = cur?.classList.contains('card');
    const cards = items.filter((el) => el.classList.contains('card'));
    const gridCols = getComputedStyle(cur.parentElement!).gridTemplateColumns.split(' ').length || cols;
    switch (a) {
      case 'left': this.focus(this.focusIndex - 1); break;
      case 'right': this.focus(this.focusIndex + 1); break;
      case 'up':
        if (isCard) this.focus(Math.max(this.focusIndex - gridCols, 0));
        else if (cards.length && this.focusIndex === cards.length) this.focus(cards.length - 1);
        else this.focus(this.focusIndex - 1);
        break;
      case 'down':
        if (isCard) this.focus(Math.min(this.focusIndex + gridCols, Math.max(cards.length, this.focusIndex + 1)));
        else this.focus(this.focusIndex + 1);
        break;
      case 'confirm': if (cur) this.activate(cur); break;
      case 'back': this.onBack(this.current); break;
      default: return false;
    }
    if (a !== 'confirm' && a !== 'back') this.onMove();
    return true;
  }
}
