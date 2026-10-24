import type { Controls } from './kart';

export type NavAction = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'pause';
export type InputMode = 'keyboard' | 'gamepad' | 'touch';

/** Merges keyboard, gamepad and touch into one Controls value, plus menu navigation events. */
export class Input {
  mode: InputMode = 'keyboard';
  private keys = new Set<string>();
  private prevItem = false;
  private prevPower = false;
  private prevPad: boolean[] = [];
  private padNavRepeat = 0;
  private prevDir: NavAction | null = null;
  private navListeners: ((a: NavAction) => void)[] = [];
  private touch = { steer: 0, drift: false, item: false, power: false, brake: false, active: false };
  private steerTouchId: number | null = null;
  private steerOrigin = 0;
  readonly touchRoot: HTMLElement;

  constructor(touchRoot: HTMLElement) {
    this.touchRoot = touchRoot;
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) {
        const nav = keyNav(e.key);
        if (nav) this.emit(nav);
      }
      this.keys.add(e.key.toLowerCase());
      this.setMode('keyboard');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('touchstart', () => this.setMode('touch'), { passive: true });
    this.bindTouch();
  }

  onNav(fn: (a: NavAction) => void): void {
    this.navListeners.push(fn);
  }

  private emit(a: NavAction): void {
    for (const fn of this.navListeners) fn(a);
  }

  private setMode(m: InputMode): void {
    if (this.mode === m) return;
    this.mode = m;
    document.body.dataset.input = m;
  }

  private bindTouch(): void {
    const steerZone = this.touchRoot.querySelector<HTMLElement>('.steer-zone')!;
    const knob = this.touchRoot.querySelector<HTMLElement>('.steer-knob')!;
    steerZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      this.steerTouchId = t.identifier;
      this.steerOrigin = t.clientX;
      this.touch.active = true;
    }, { passive: false });
    steerZone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== this.steerTouchId) continue;
        const dx = t.clientX - this.steerOrigin;
        this.touch.steer = Math.max(-1, Math.min(1, dx / 55));
        knob.style.transform = `translateX(${this.touch.steer * 46}px)`;
      }
    }, { passive: false });
    const endSteer = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== this.steerTouchId) continue;
        this.steerTouchId = null;
        this.touch.steer = 0;
        knob.style.transform = '';
      }
    };
    steerZone.addEventListener('touchend', endSteer);
    steerZone.addEventListener('touchcancel', endSteer);

    const hold = (sel: string, key: 'drift' | 'item' | 'power' | 'brake') => {
      const el = this.touchRoot.querySelector<HTMLElement>(sel)!;
      el.addEventListener('touchstart', (e) => { e.preventDefault(); this.touch[key] = true; el.classList.add('down'); this.touch.active = true; }, { passive: false });
      const up = (e: TouchEvent) => { e.preventDefault(); this.touch[key] = false; el.classList.remove('down'); };
      el.addEventListener('touchend', up, { passive: false });
      el.addEventListener('touchcancel', up, { passive: false });
    };
    hold('.btn-drift', 'drift');
    hold('.btn-item', 'item');
    hold('.btn-power', 'power');
    hold('.btn-brake', 'brake');
    const pause = this.touchRoot.querySelector<HTMLElement>('.btn-pause')!;
    pause.addEventListener('touchstart', (e) => { e.preventDefault(); this.emit('pause'); }, { passive: false });
  }

  /** Poll once per frame: returns driving controls and fires gamepad nav events. */
  poll(dt: number): Controls {
    const k = this.keys;
    let steer = 0, throttle = 0, drift = false, item = false, power = false;

    if (k.has('arrowleft') || k.has('a')) steer -= 1;
    if (k.has('arrowright') || k.has('d')) steer += 1;
    if (k.has('arrowup') || k.has('w')) throttle += 1;
    if (k.has('arrowdown') || k.has('s')) throttle -= 1;
    if (k.has(' ') || k.has('shift')) drift = true;
    if (k.has('e') || k.has('control') || k.has('f')) item = true;
    if (k.has('q') || k.has('r')) power = true;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      const b = (i: number) => !!pad.buttons[i]?.pressed;
      const v = (i: number) => pad.buttons[i]?.value ?? 0;
      const ax = pad.axes[0] ?? 0;
      const any = pad.buttons.some((x) => x.pressed) || Math.abs(ax) > 0.3;
      if (any) this.setMode('gamepad');
      // Standard mapping: A=0 B=1 X=2 Y=3 LB=4 RB=5 LT=6 RT=7 Back=8 Start=9 Dpad=12..15
      const stick = Math.abs(ax) > 0.15 ? (ax - Math.sign(ax) * 0.15) / 0.85 : 0;
      steer += stick + (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
      throttle += Math.max(v(7), b(0) ? 1 : 0) - Math.max(v(6), b(1) ? 1 : 0);
      if (b(5) || b(4)) drift = true;
      if (b(2)) item = true;
      if (b(3)) power = true;
      this.padNav(pad, dt);
    }

    if (this.touch.active) {
      steer += this.touch.steer;
      // Touch auto-accelerates; brake button reverses.
      throttle += this.touch.brake ? -1 : 1;
      drift ||= this.touch.drift;
      item ||= this.touch.item;
      power ||= this.touch.power;
    }

    const itemEdge = item && !this.prevItem;
    const powerEdge = power && !this.prevPower;
    this.prevItem = item;
    this.prevPower = power;
    return {
      steer: Math.max(-1, Math.min(1, steer)),
      throttle: Math.max(-1, Math.min(1, throttle)),
      drift,
      item: itemEdge,
      power: powerEdge,
    };
  }

  /** Touch driving starts only once a race begins. */
  setTouchDriving(on: boolean): void {
    if (!on) {
      this.touch = { steer: 0, drift: false, item: false, power: false, brake: false, active: false };
    } else if (this.mode === 'touch') {
      this.touch.active = true;
    }
  }

  private padNav(pad: Gamepad, dt: number): void {
    const pressed = pad.buttons.map((x) => x.pressed);
    const edge = (i: number) => pressed[i] && !this.prevPad[i];
    if (edge(0)) this.emit('confirm');
    if (edge(1)) this.emit('back');
    if (edge(9)) this.emit('pause');
    const ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
    let dir: NavAction | null = null;
    if (pressed[12] || ay < -0.6) dir = 'up';
    else if (pressed[13] || ay > 0.6) dir = 'down';
    else if (pressed[14] || ax < -0.6) dir = 'left';
    else if (pressed[15] || ax > 0.6) dir = 'right';
    if (dir !== this.prevDir) {
      if (dir) this.emit(dir);
      this.padNavRepeat = 0.4;
    } else if (dir) {
      this.padNavRepeat -= dt;
      if (this.padNavRepeat <= 0) {
        this.emit(dir);
        this.padNavRepeat = 0.16;
      }
    }
    this.prevDir = dir;
    this.prevPad = pressed;
  }
}

function keyNav(key: string): NavAction | null {
  switch (key) {
    case 'ArrowUp': return 'up';
    case 'ArrowDown': return 'down';
    case 'ArrowLeft': return 'left';
    case 'ArrowRight': return 'right';
    case 'Enter': return 'confirm';
    case 'Backspace': return 'back';
    case 'Escape': case 'p': case 'P': return 'pause';
    default: return null;
  }
}
