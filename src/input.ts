// Polled input: systems read state each frame instead of reacting to events.

export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  mouseDx = 0;
  mouseDy = 0;
  lmb = false;
  rmb = false;
  locked = false;

  constructor(private target: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => {
      this.down.clear();
      this.lmb = this.rmb = false;
    });
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDx += e.movementX;
      this.mouseDy += e.movementY;
    });
    addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) {
        this.lmb = true;
        this.pressed.add('Mouse0');
      }
      if (e.button === 2) this.rmb = true;
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.lmb = false;
      if (e.button === 2) this.rmb = false;
    });
    addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.target;
      if (!this.locked) this.lmb = this.rmb = false;
    });
  }

  lock(): void {
    this.target.requestPointerLock();
  }

  isDown(code: string): boolean {
    return this.down.has(code);
  }

  /** True only on the first frame the key went down. */
  wasPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  /** Call at the end of each frame. */
  endFrame(): void {
    this.pressed.clear();
    this.mouseDx = this.mouseDy = 0;
  }
}
