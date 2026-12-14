import * as THREE from 'three';
import type { Player } from './player';
import type { Weapon } from './weapon';
import type { Level } from './level';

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
  };
  private frames = 0;
  private fpsTime = 0;
  private fps = 0;

  update(dt: number, player: Player, weapon: Weapon, level: Level): void {
    // Crosshair gap = where the spread cone meets the screen.
    const halfFov = THREE.MathUtils.degToRad(player.camera.fov / 2);
    const gap = 4 + (Math.tan(THREE.MathUtils.degToRad(weapon.spread)) / Math.tan(halfFov)) * (innerHeight / 2);
    const [t, b, l, r] = this.arms;
    t.style.top = `${-gap - 8}px`;
    b.style.top = `${gap}px`;
    l.style.left = `${-gap - 8}px`;
    r.style.left = `${gap}px`;
    this.cross.style.opacity = String(1 - player.ads);

    this.el.hit.style.opacity = String(Math.max(0, 1 - weapon.sinceHit * 5));

    const s = weapon.state;
    this.el.mag.textContent = String(s.mag);
    this.el.mag.style.color = s.mag === 0 ? '#f55' : s.mag <= 5 ? '#fc6' : '';
    this.el.reserve.textContent = String(s.reserve);
    this.el.mode.textContent = s.mode.toUpperCase();
    this.el.reloading.style.display = s.reloading ? 'block' : 'none';

    const lean = player.lean > 0.2 ? '  LEAN R' : player.lean < -0.2 ? '  LEAN L' : '';
    this.el.stance.textContent = player.stance.toUpperCase() + (player.walking ? '  WALK' : '') + lean;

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
      `${this.fps} fps\n` +
      `spread ${weapon.spread.toFixed(2)}°  speed ${player.speed.toFixed(1)} m/s\n` +
      `hostiles ${st.hostileHits}/${total}  friendly hits ${st.friendlyHits}  accuracy ${acc}%`;
  }
}
