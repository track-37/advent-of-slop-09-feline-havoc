// Keyboard state with a buffered jump (cats land and immediately re-jump) and
// a sneak modifier. Touch controls arrive with the mobile round.

export class Input {
  private readonly keys = new Set<string>();
  private jumpQueued = false;
  /** queued action presses, drained one per physics substep so a fast
   *  double-tap never coalesces into a single swat on slow frames */
  private actionQueue: number[] = [];
  enabled = false;
  private touchX = 0;
  private touchZ = 0;
  private sneakHeld = false;

  setSneak(v: boolean): void {
    this.sneakHeld = v;
  }

  /** virtual stick / button input from touch devices */
  setTouch(x: number, z: number): void {
    this.touchX = x;
    this.touchZ = z;
  }

  queueJump(): void {
    this.jumpQueued = true;
  }

  private hintQueued = false;

  queueHint(): void {
    this.hintQueued = true;
  }

  consumeHint(): boolean {
    const h = this.hintQueued;
    this.hintQueued = false;
    return h;
  }

  attach(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) {
      if (isGameKey(e.code)) e.preventDefault();
      return;
    }
    if (isGameKey(e.code)) e.preventDefault();
    this.keys.add(e.code);
    if (e.code === 'Space') this.jumpQueued = true;
    if (e.code === 'KeyH') this.hintQueued = true;
    if (e.code === 'KeyE' || e.code === 'KeyF') {
      if (this.actionQueue.length < 4) this.actionQueue.push(e.timeStamp);
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly onBlur = (): void => {
    this.keys.clear();
    this.jumpQueued = false;
    this.actionQueue = [];
  };

  /** Consume a buffered jump press. */
  consumeJump(): boolean {
    const j = this.jumpQueued;
    this.jumpQueued = false;
    return j;
  }

  /** Queue an action (swat / pounce) from a tap or click. */
  queueAction(): void {
    if (this.actionQueue.length < 4) this.actionQueue.push(0);
  }

  /** Drain one queued action. */
  consumeAction(): boolean {
    return this.actionQueue.shift() !== undefined;
  }

  get queued(): number {
    return this.actionQueue.length;
  }

  /** Raw axes; -1..1. Forward is +z (away from the camera). The virtual
   *  stick wins over keys while it is deflected. */
  axes(): { x: number; z: number } {
    let x = 0;
    let z = 0;
    if (Math.hypot(this.touchX, this.touchZ) > 0.12) {
      return { x: this.touchX, z: this.touchZ };
    }
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    return { x, z };
  }

  get sneak(): boolean {
    return this.sneakHeld || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }
}

function isGameKey(code: string): boolean {
  return (
    code === 'Space' ||
    code === 'ArrowUp' ||
    code === 'ArrowDown' ||
    code === 'ArrowLeft' ||
    code === 'ArrowRight' ||
    code.startsWith('Key')
  );
}