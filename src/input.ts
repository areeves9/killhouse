// Action-based input. Keyboard/mouse and gamepad both feed the same per-frame actions,
// so gameplay code never asks "which key?", only "is the player firing?".

export type Action = 'crouch' | 'reload' | 'fireMode' | 'reset' | 'fire' | 'interact' | 'start' | 'lowReady' | 'look';

// Standard Gamepad mapping (DualSense / DualShock / Xbox in Chrome).
const PAD = {
  cross: 0, circle: 1, square: 2, triangle: 3,
  l1: 4, r1: 5, l2: 6, r2: 7,
  create: 8, options: 9, l3: 10, r3: 11,
  up: 12, down: 13, left: 14, right: 15,
  touchpad: 17,
};
const STICK_DEADZONE = 0.12;
const TRIGGER_THRESHOLD = 0.3;
/** L2 is two-stage: a light pull focuses, a full pull aims down sights. */
const L2_FOCUS = 0.12;
const L2_ADS = 0.8;
/** Full right-stick deflection turns as fast as this many mouse pixels per second. */
const PAD_LOOK_RATE = 1500;

export class Input {
  // --- Per-frame actions (read these from gameplay code) ---
  /** x = strafe right, y = forward. Length ≤ 1; analog on a stick. */
  readonly move = { x: 0, y: 0 };
  lookDx = 0;
  lookDy = 0;
  fire = false;
  ads = false;
  /** Light zoom without raising the sights. */
  focus = false;
  sprint = false;
  slow = false;
  freeLook = false;
  /** -1 left .. 1 right */
  lean = 0;
  /** True if the gamepad was the last device used (for rumble, UI hints). */
  usingPad = false;
  locked = false;
  private padSession = false;

  // --- Raw state ---
  private keys = new Set<string>();
  private keyPressed = new Set<string>();
  private mouseDx = 0;
  private mouseDy = 0;
  private lmb = false;
  private rmb = false;
  private mmb = false;
  private lmbPressed = false;
  private padPrev: boolean[] = [];
  private padSprint = false;
  private padFreeLook = false;
  private pressedActions = new Set<Action>();

  constructor(private target: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.code === 'AltLeft' || e.code === 'AltRight') e.preventDefault(); // stop menu focus on Windows
      if (e.code === 'Escape') this.padSession = false;
      if (!e.repeat) this.keyPressed.add(e.code);
      this.keys.add(e.code);
      this.usingPad = false;
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => {
      this.keys.clear();
      this.lmb = this.rmb = this.mmb = false;
    });
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDx += e.movementX;
      this.mouseDy += e.movementY;
      this.usingPad = false;
    });
    addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) [this.lmb, this.lmbPressed] = [true, true];
      if (e.button === 1) this.mmb = true;
      if (e.button === 2) this.rmb = true;
      this.usingPad = false;
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.lmb = false;
      if (e.button === 1) this.mmb = false;
      if (e.button === 2) this.rmb = false;
    });
    addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.target;
      if (!this.locked) this.lmb = this.rmb = this.mmb = false;
    });
  }

  /** The game is taking input: pointer locked, or a controller session is running. */
  get active(): boolean {
    return this.locked || this.padSession;
  }

  lock(): void {
    this.target.requestPointerLock();
  }

  pressed(a: Action): boolean {
    return this.pressedActions.has(a);
  }

  /** Short rumble on the active controller, if it supports it. */
  rumble(strong: number, weak: number, ms: number): void {
    if (!this.usingPad) return;
    const pad = firstPad();
    // vibrationActuator isn't in every TS DOM lib yet.
    const act = (pad as unknown as { vibrationActuator?: { playEffect: (t: string, p: object) => Promise<unknown> } })?.vibrationActuator;
    act?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
  }

  /** Combine all devices into this frame's actions. Call once at the start of each frame. */
  poll(dt: number): void {
    this.pressedActions.clear();
    const k = (c: string) => this.keys.has(c);
    const kp = (c: string) => this.keyPressed.has(c);

    // --- Gamepad ---
    const pad = firstPad();
    const b = (i: number) => !!pad?.buttons[i]?.pressed;
    const bp = (i: number) => b(i) && !this.padPrev[i];
    const trig = (i: number) => (pad?.buttons[i]?.value ?? 0) > TRIGGER_THRESHOLD;
    const ls = stick(pad?.axes[0] ?? 0, pad?.axes[1] ?? 0);
    const rs = stick(pad?.axes[2] ?? 0, pad?.axes[3] ?? 0);
    if (pad && (ls.x || ls.y || rs.x || rs.y || pad.buttons.some((x) => x.pressed))) this.usingPad = true;

    if (bp(PAD.options)) {
      if (this.active) {
        this.padSession = false;
        if (this.locked) document.exitPointerLock();
      } else {
        this.padSession = true;
        this.pressedActions.add('start');
      }
    } else if (!this.active && bp(PAD.cross)) {
      this.padSession = true;
      this.pressedActions.add('start');
    }

    if (!this.active) {
      this.clearActions();
      this.endPoll(pad);
      return;
    }

    // --- Keyboard / mouse ---
    const kx = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0);
    const ky = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0);
    const kl = Math.hypot(kx, ky) || 1;

    // Stick wins when it's being pushed; keyboard otherwise.
    const usePadMove = ls.x !== 0 || ls.y !== 0;
    this.move.x = usePadMove ? ls.x : kx / kl;
    this.move.y = usePadMove ? -ls.y : ky / kl;

    // Squared response curve: precise near center, fast at the edge.
    const curve = (v: number) => Math.sign(v) * v * v;
    this.lookDx = this.mouseDx + curve(rs.x) * PAD_LOOK_RATE * dt;
    this.lookDy = this.mouseDy + curve(rs.y) * PAD_LOOK_RATE * dt;

    this.fire = this.lmb || trig(PAD.r2);
    const l2 = pad?.buttons[PAD.l2]?.value ?? 0;
    this.ads = this.rmb || l2 > L2_ADS;
    this.focus = !this.ads && (k('KeyZ') || l2 > L2_FOCUS);
    this.lean = ((k('KeyE') || b(PAD.r1)) ? 1 : 0) - ((k('KeyQ') || b(PAD.l1)) ? 1 : 0);
    this.slow = k('AltLeft') || k('AltRight');

    // Pad sprint latches on L3 and drops when you stop pushing forward, fire, or aim.
    if (bp(PAD.l3)) this.padSprint = !this.padSprint;
    if (this.padSprint && (-ls.y < 0.5 || this.fire || this.ads)) this.padSprint = false;
    this.sprint = k('ShiftLeft') || k('ShiftRight') || this.padSprint;

    if (bp(PAD.r3)) this.padFreeLook = !this.padFreeLook;
    this.freeLook = k('KeyV') || this.mmb || this.padFreeLook;

    if (kp('KeyC') || bp(PAD.circle)) this.pressedActions.add('crouch');
    if (kp('KeyR') || bp(PAD.square)) this.pressedActions.add('reload');
    if (kp('KeyB') || bp(PAD.up)) this.pressedActions.add('fireMode');
    if (kp('KeyX') || bp(PAD.down)) this.pressedActions.add('lowReady');
    if (kp('KeyL')) this.pressedActions.add('look');
    if (kp('KeyT') || bp(PAD.touchpad) || bp(PAD.create)) this.pressedActions.add('reset');
    if (kp('KeyF') || bp(PAD.triangle)) this.pressedActions.add('interact');
    if (this.lmbPressed || (trig(PAD.r2) && !this.padPrev[PAD.r2])) this.pressedActions.add('fire');

    this.endPoll(pad);
  }

  private clearActions(): void {
    this.move.x = this.move.y = this.lookDx = this.lookDy = this.lean = 0;
    this.fire = this.ads = this.focus = this.sprint = this.slow = this.freeLook = false;
    this.padSprint = this.padFreeLook = false;
  }

  private endPoll(pad: Gamepad | null): void {
    this.padPrev = pad
      ? pad.buttons.map((x, i) => (i === PAD.r2 || i === PAD.l2 ? x.value > TRIGGER_THRESHOLD : x.pressed))
      : [];
    this.keyPressed.clear();
    this.lmbPressed = false;
    this.mouseDx = this.mouseDy = 0;
  }
}

function firstPad(): Gamepad | null {
  for (const p of navigator.getGamepads?.() ?? []) if (p?.connected) return p;
  return null;
}

/** Radial deadzone, rescaled so output starts at 0 just past the deadzone. */
function stick(x: number, y: number): { x: number; y: number } {
  const len = Math.hypot(x, y);
  if (len < STICK_DEADZONE) return { x: 0, y: 0 };
  const scaled = Math.min((len - STICK_DEADZONE) / (1 - STICK_DEADZONE), 1);
  return { x: (x / len) * scaled, y: (y / len) * scaled };
}
