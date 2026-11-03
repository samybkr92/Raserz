import type { Controls } from './game/kart';

export type NavAction = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'pause' | 'tabL' | 'tabR' | 'camera';
export type InputMode = 'keyboard' | 'gamepad' | 'touch';
export type PadBrand = 'ps' | 'xbox' | 'switch';

export interface PadLabels {
  brandName: string;
  confirm: string;
  back: string;
  pod: string;
  ult: string;
  nitro: string;
  drift: string;
  throttle: string;
  brake: string;
  cam: string;
  pause: string;
  tabL: string;
  tabR: string;
}

export function padLabels(brand: PadBrand = 'xbox'): PadLabels {
  if (brand === 'ps') {
    return {
      brandName: 'PlayStation DualSense / DualShock',
      confirm: 'CROSS',
      back: 'CIRCLE',
      pod: 'SQUARE',
      ult: 'TRIANGLE',
      nitro: 'L1',
      drift: 'R1',
      throttle: 'R2',
      brake: 'L2',
      cam: 'R3 / TOUCH',
      pause: 'OPTIONS',
      tabL: 'L1',
      tabR: 'R1',
    };
  }
  if (brand === 'switch') {
    return {
      brandName: 'Nintendo Switch Pro Controller',
      confirm: 'B',
      back: 'A',
      pod: 'Y',
      ult: 'X',
      nitro: 'L',
      drift: 'R',
      throttle: 'ZR',
      brake: 'ZL',
      cam: 'R-STICK',
      pause: 'PLUS',
      tabL: 'L',
      tabR: 'R',
    };
  }
  return {
    brandName: 'Xbox Wireless / Console Controller',
    confirm: 'A',
    back: 'B',
    pod: 'X',
    ult: 'Y',
    nitro: 'LB',
    drift: 'RB',
    throttle: 'RT',
    brake: 'LT',
    cam: 'R3 / VIEW',
    pause: 'MENU',
    tabL: 'LB',
    tabR: 'RB',
  };
}

function detectPadBrand(id: string): PadBrand {
  const s = id.toLowerCase();
  if (s.includes('054c') || s.includes('playstation') || s.includes('dualsense') || s.includes('dualshock') || s.includes('wireless controller')) {
    return 'ps';
  }
  if (s.includes('057e') || s.includes('nintendo') || s.includes('switch') || s.includes('pro controller')) {
    return 'switch';
  }
  return 'xbox';
}

/** Keyboard + Console Gamepad + Touch merged into one Controls value, plus menu navigation & haptic rumble. */
export class Input {
  mode: InputMode = 'keyboard';
  padConnected = false;
  padName = '';
  padBrand: PadBrand = 'xbox';
  vibrationEnabled = true;
  /** Normalized Right-Stick vector (-1..1) for 3D Showroom camera orbit/zoom. */
  rightStick = { x: 0, y: 0 };

  private keys = new Set<string>();
  /** Keys pressed since the last poll — a tap shorter than one frame still counts. */
  private tapped = new Set<string>();
  private prev = { item: false, ult: false, nitro: false };
  private prevPad: boolean[] = [];
  private repeat = 0;
  private prevDir: NavAction | null = null;
  private listeners: ((a: NavAction) => void)[] = [];
  private modeListeners: ((m: InputMode) => void)[] = [];
  private touch = { steer: 0, drift: false, item: false, ult: false, nitro: false, brake: false, active: false };
  private touchTap = { item: false, ult: false, nitro: false };
  private steerId: number | null = null;
  /** Touch steering: drag the left side, or tilt the device (Master Spec §1 settings). */
  steerMode: 'drag' | 'tilt' = 'drag';
  private tiltRaw = 0;
  private tiltZero = 0;
  private tiltBound = false;
  private steerOrigin = 0;
  private lastRumbleAt = 0;

  constructor(private readonly touchRoot: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      // Typing in a text field (online name): only Enter/Escape/Up/Down leave it.
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) {
        if (['Enter', 'Escape', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
          (t as HTMLInputElement).blur();
          e.preventDefault();
          if (e.key.startsWith('Arrow')) this.emit(keyNav(e.key)!);
        }
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Tab'].includes(e.key)) e.preventDefault();
      if (!e.repeat) { const n = keyNav(e.key); if (n) this.emit(n); }
      this.keys.add(e.key.toLowerCase());
      this.tapped.add(e.key.toLowerCase());
      this.setMode('keyboard');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('touchstart', () => this.setMode('touch'), { passive: true });
    window.addEventListener('mousedown', () => { if (this.mode === 'touch') return; this.setMode('keyboard'); });

    window.addEventListener('gamepadconnected', (e: GamepadEvent) => {
      this.padConnected = true;
      this.padName = e.gamepad.id || 'Console Controller';
      this.padBrand = detectPadBrand(this.padName);
      this.setMode('gamepad');
      this.rumble(0.35, 0.5, 120);
    });
    window.addEventListener('gamepaddisconnected', () => {
      const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
      this.padConnected = pads.length > 0;
      if (!this.padConnected && this.mode === 'gamepad') {
        this.setMode('keyboard');
      }
    });

    this.bindTouch();
  }

  onNav(fn: (a: NavAction) => void): void { this.listeners.push(fn); }
  onModeChange(fn: (m: InputMode) => void): void { this.modeListeners.push(fn); }
  private emit(a: NavAction): void { for (const fn of this.listeners) fn(a); }

  get labels(): PadLabels {
    return padLabels(this.padBrand);
  }

  private setMode(m: InputMode): void {
    if (this.mode === m) return;
    this.mode = m;
    document.body.dataset.input = m;
    for (const fn of this.modeListeners) fn(m);
  }

  /** Trigger dual-motor console controller haptic vibration if supported and enabled. */
  rumble(strongMagnitude = 0.5, weakMagnitude = 0.5, durationMs = 120): void {
    if (!this.vibrationEnabled) return;
    const now = performance.now();
    if (now - this.lastRumbleAt < 45) return;
    this.lastRumbleAt = now;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const pad of pads) {
        if (!pad) continue;
        const actuator = (pad as Gamepad & {
          vibrationActuator?: {
            playEffect?: (
              type: string,
              params: { startDelay: number; duration: number; weakMagnitude: number; strongMagnitude: number },
            ) => Promise<unknown>;
          };
        }).vibrationActuator;
        if (actuator?.playEffect) {
          void actuator.playEffect('dual-rumble', {
            startDelay: 0,
            duration: durationMs,
            weakMagnitude: Math.max(0, Math.min(1, weakMagnitude)),
            strongMagnitude: Math.max(0, Math.min(1, strongMagnitude)),
          });
        }
      }
    } catch {
      // Ignore browser haptic permission/actuator errors
    }
  }

  private bindTouch(): void {
    const zone = this.touchRoot.querySelector<HTMLElement>('.steer-zone')!;
    const knob = this.touchRoot.querySelector<HTMLElement>('.steer-knob')!;
    zone.addEventListener('touchstart', (e) => { e.preventDefault(); const t = e.changedTouches[0]; this.steerId = t.identifier; this.steerOrigin = t.clientX; this.touch.active = true; }, { passive: false });
    zone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== this.steerId) continue;
        this.touch.steer = Math.max(-1, Math.min(1, (t.clientX - this.steerOrigin) / 55));
        knob.style.transform = `translateX(${this.touch.steer * 46}px)`;
      }
    }, { passive: false });
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) if (t.identifier === this.steerId) { this.steerId = null; this.touch.steer = 0; knob.style.transform = ''; }
    };
    zone.addEventListener('touchend', end);
    zone.addEventListener('touchcancel', end);
    const hold = (sel: string, key: 'drift' | 'item' | 'ult' | 'nitro' | 'brake') => {
      const el = this.touchRoot.querySelector<HTMLElement>(sel)!;
      el.addEventListener('touchstart', (e) => { e.preventDefault(); this.touch[key] = true; if (key in this.touchTap) this.touchTap[key as 'item'] = true; el.classList.add('down'); this.touch.active = true; }, { passive: false });
      const up = (e: TouchEvent) => { e.preventDefault(); this.touch[key] = false; el.classList.remove('down'); };
      el.addEventListener('touchend', up, { passive: false });
      el.addEventListener('touchcancel', up, { passive: false });
    };
    hold('.btn-drift', 'drift'); hold('.btn-item', 'item'); hold('.btn-ult', 'ult'); hold('.btn-nitro', 'nitro'); hold('.btn-brake', 'brake');
    this.touchRoot.querySelector<HTMLElement>('.btn-pause')!.addEventListener('touchstart', (e) => { e.preventDefault(); this.emit('pause'); }, { passive: false });
  }

  setTouchDriving(on: boolean): void {
    if (!on) this.touch = { steer: 0, drift: false, item: false, ult: false, nitro: false, brake: false, active: false };
    else if (this.mode === 'touch') this.touch.active = true;
    // Whatever angle the device is held at when a race starts counts as straight ahead.
    if (on) this.tiltZero = this.tiltRaw;
    document.body.dataset.steer = this.steerMode;
  }

  /** Switch touch steering; tilt asks for motion permission where the browser requires it (iOS). */
  async setSteerMode(m: 'drag' | 'tilt'): Promise<boolean> {
    if (m === 'tilt') {
      const D = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
      if (!D) return false;
      if (D.requestPermission) {
        try { if (await D.requestPermission() !== 'granted') return false; } catch { return false; }
      }
      if (!this.tiltBound) {
        this.tiltBound = true;
        window.addEventListener('deviceorientation', (e) => {
          const angle = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) as number;
          const beta = e.beta ?? 0, gamma = e.gamma ?? 0;
          // Landscape uses the long axis (beta); portrait uses gamma.
          this.tiltRaw = angle === 90 ? beta : angle === 270 || angle === -90 ? -beta : gamma;
        });
      }
    }
    this.steerMode = m;
    this.tiltZero = this.tiltRaw;
    document.body.dataset.steer = m;
    return true;
  }

  private tiltSteer(): number {
    const d = this.tiltRaw - this.tiltZero;
    const dead = 2.5;
    return Math.abs(d) < dead ? 0 : Math.max(-1, Math.min(1, (d - Math.sign(d) * dead) / 22));
  }

  private padRewind = false;
  /** Rewind is held: Backspace, or View / Share on a controller. */
  get rewindHeld(): boolean { return this.keys.has('backspace') || this.padRewind; }

  poll(dt: number): Controls {
    const k = this.keys;
    const tap = (key: string) => k.has(key) || this.tapped.has(key);
    let steer = 0, throttle = 0, drift = false, item = false, ult = false, nitro = false;
    if (k.has('arrowleft') || k.has('a')) steer -= 1;
    if (k.has('arrowright') || k.has('d')) steer += 1;
    if (k.has('arrowup') || k.has('w')) throttle += 1;
    if (k.has('arrowdown') || k.has('s')) throttle -= 1;
    if (k.has(' ')) drift = true;
    if (tap('shift') || tap('n')) nitro = true;
    if (tap('e') || tap('f')) item = true;
    if (tap('q') || tap('r')) ult = true;
    // A press that started and ended between frames: count it once as a fresh edge.
    const quick = { nitro: (this.tapped.has('shift') || this.tapped.has('n')) && !(k.has('shift') || k.has('n')), item: (this.tapped.has('e') || this.tapped.has('f')) && !(k.has('e') || k.has('f')), ult: (this.tapped.has('q') || this.tapped.has('r')) && !(k.has('q') || k.has('r')) };
    this.tapped.clear();

    this.rightStick.x = 0;
    this.rightStick.y = 0;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let anyPad = false;
    this.padRewind = false;
    for (const pad of pads) {
      if (!pad) continue;
      anyPad = true;
      if (!this.padConnected || this.padName !== pad.id) {
        this.padConnected = true;
        this.padName = pad.id || 'Console Controller';
        this.padBrand = detectPadBrand(this.padName);
      }
      const b = (i: number) => !!pad.buttons[i]?.pressed;
      const v = (i: number) => pad.buttons[i]?.value ?? 0;
      const ax = pad.axes[0] ?? 0;
      const rx = pad.axes[2] ?? 0;
      const ry = pad.axes[3] ?? 0;
      if (Math.abs(rx) > 0.16) this.rightStick.x = (rx - Math.sign(rx) * 0.16) / 0.84;
      if (Math.abs(ry) > 0.16) this.rightStick.y = (ry - Math.sign(ry) * 0.16) / 0.84;
      if (pad.buttons.some((x) => x.pressed) || Math.abs(ax) > 0.22 || Math.abs(rx) > 0.22 || Math.abs(ry) > 0.22) {
        this.setMode('gamepad');
      }
      // Progressive steering curve with 0.12 deadzone for precision console thumbsticks
      const stickSteer = Math.abs(ax) > 0.12
        ? Math.sign(ax) * Math.pow((Math.abs(ax) - 0.12) / 0.88, 1.28)
        : 0;
      steer += stickSteer + (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
      // Analog RT/R2 (button 7) or Cross/A (button 0) for throttle; LT/L2 (button 6) or Circle/B (button 1) for brake
      throttle += Math.max(v(7), b(0) ? 1 : 0) - Math.max(v(6), b(1) ? 1 : 0);
      // RB/R1 (button 5) or handbrake triggers drift
      if (b(5)) drift = true;
      // LB/L1 (button 4) or L3 (button 10) triggers Nitro
      if (b(4) || b(10)) nitro = true;
      // X / Square (button 2) fires Pod
      if (b(2)) item = true;
      // Y / Triangle (button 3) fires Ultimate
      if (b(3)) ult = true;
      // View / Share (button 8) rewinds while held
      if (b(8)) this.padRewind = true;
      this.padNav(pad, dt);
    }
    this.padConnected = anyPad;
    if (this.touch.active) {
      steer += this.steerMode === 'tilt' ? this.tiltSteer() : this.touch.steer;
      throttle += this.touch.brake ? -1 : 1;
      drift ||= this.touch.drift; item ||= this.touch.item || this.touchTap.item; ult ||= this.touch.ult || this.touchTap.ult; nitro ||= this.touch.nitro || this.touchTap.nitro;
    }
    const tQuick = { ...this.touchTap };
    this.touchTap = { item: false, ult: false, nitro: false };
    const fresh = (now: boolean, before: boolean, q: boolean) => now && (!before || q);
    const out: Controls = {
      steer: Math.max(-1, Math.min(1, steer)), throttle: Math.max(-1, Math.min(1, throttle)), drift,
      item: fresh(item, this.prev.item, quick.item || tQuick.item), ult: fresh(ult, this.prev.ult, quick.ult || tQuick.ult), nitro: fresh(nitro, this.prev.nitro, quick.nitro || tQuick.nitro),
    };
    // A tap that already ended must not count as "still held" next frame.
    this.prev = { item: item && !(quick.item || tQuick.item), ult: ult && !(quick.ult || tQuick.ult), nitro: nitro && !(quick.nitro || tQuick.nitro) };
    return out;
  }

  private padNav(pad: Gamepad, dt: number): void {
    const p = pad.buttons.map((x) => x.pressed);
    const edge = (i: number) => p[i] && !this.prevPad[i];
    if (edge(0)) this.emit('confirm');
    if (edge(1)) this.emit('back');
    if (edge(9)) this.emit('pause');
    if (edge(11)) this.emit('camera');
    if (edge(4)) this.emit('tabL');
    if (edge(5)) this.emit('tabR');
    const ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
    let dir: NavAction | null = null;
    if (p[12] || ay < -0.55) dir = 'up';
    else if (p[13] || ay > 0.55) dir = 'down';
    else if (p[14] || ax < -0.55) dir = 'left';
    else if (p[15] || ax > 0.55) dir = 'right';
    if (dir !== this.prevDir) { if (dir) this.emit(dir); this.repeat = 0.36; }
    else if (dir) { this.repeat -= dt; if (this.repeat <= 0) { this.emit(dir); this.repeat = 0.14; } }
    this.prevDir = dir;
    this.prevPad = p;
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
    case '[': return 'tabL';
    case ']': return 'tabR';
    default: return null;
  }
}
