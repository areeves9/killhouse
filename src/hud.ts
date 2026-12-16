import * as THREE from 'three';
import type { Player } from './player';
import type { Weapon } from './weapon';
import type { Door, Level } from './level';
import type { Input } from './input';

const $ = (id: string) => document.getElementById(id)!;

export class Hud {
  private cross = $('crosshair');
  private arms = ['t', 'b', 'l', 'r'].map((c) => this.cross.querySelector<HTMLElement>('.' + c)!);
  private el = {
    hit: $('hitmarker'),
    mag: $('mag'),
    reserve: $('reserve'),
    mode: $('mode'),
    stance: $('stance'),
    stats: $('stats'),
    reloading: $('reloading'),
    prompt: $('prompt'),
  };
  private frames = 0;
  private fpsTime = 0;
  private fps = 0;
  /** Spread as drawn: eased toward the real value so the pips glide instead of jumping. */
  private shownSpread = 0;

  update(dt: number, player: Player, weapon: Weapon, level: Level, input: Input, door?: Door): void {
    // Crosshair gap = where the spread cone meets the screen.
    const halfFov = THREE.MathUtils.degToRad(player.camera.fov / 2);
    this.shownSpread = THREE.MathUtils.damp(this.shownSpread, weapon.spread, 18, dt);
    const gap = 4 + (Math.tan(THREE.MathUtils.degToRad(this.shownSpread)) / Math.tan(halfFov)) * (innerHeight / 2);
    const [t, b, l, r] = this.arms;
    t.style.top = `${-gap - 8}px`;
    b.style.top = `${gap}px`;
    l.style.left = `${-gap - 8}px`;
    r.style.left = `${gap}px`;
    // No crosshair while aiming, sprinting, or free-looking (it wouldn't show where the rifle points).
    this.cross.style.opacity = player.freeLooking
      ? '0'
      : String((1 - player.ads) * (1 - player.sprintBlend) * (1 - player.lowBlend));

    this.el.hit.style.opacity = String(Math.max(0, 1 - weapon.sinceHit * 5));

    const s = weapon.state;
    this.el.mag.textContent = String(s.mag);
    this.el.mag.style.color = s.mag === 0 ? '#f55' : s.mag <= 5 ? '#fc6' : '';
    this.el.reserve.textContent = String(s.reserve);
    this.el.mode.textContent = s.mode.toUpperCase();
    this.el.reloading.style.display = s.reloading ? 'block' : 'none';

    const tags = [
      player.stance.toUpperCase(),
      player.sprinting ? 'SPRINT' : player.slow ? 'SLOW' : '',
      player.lean > 0.2 ? 'LEAN R' : player.lean < -0.2 ? 'LEAN L' : '',
      player.focus > 0.5 ? 'FOCUS' : '',
      player.lowReady ? 'LOW READY' : '',
      player.freeLooking ? 'FREE LOOK' : '',
    ];
    this.el.stance.textContent = tags.filter(Boolean).join('  ');

    if (door) {
      const verb = door.goal === 0 ? 'Open' : 'Close';
      this.el.prompt.textContent = `${input.usingPad ? '△' : 'F'}  ${verb} door`;
      this.el.prompt.style.display = 'block';
    } else {
      this.el.prompt.style.display = 'none';
    }

    this.frames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = Math.round(this.frames / this.fpsTime);
      this.frames = 0;
      this.fpsTime = 0;
    }
    const st = weapon.stats;
    const total = [...level.targets.values()].filter((x) => !x.friendly).length;
    const acc = st.fired ? Math.round(((st.hostileHits + st.friendlyHits) / st.fired) * 100) : 0;
    this.el.stats.textContent =
      `${this.fps} fps  ${input.usingPad ? 'controller' : 'keyboard/mouse'}\n` +
      `spread ${weapon.spread.toFixed(2)}°  speed ${player.speed.toFixed(1)} m/s\n` +
      `hostiles ${st.hostileHits}/${total}  friendly hits ${st.friendlyHits}  accuracy ${acc}%`;
  }
}
