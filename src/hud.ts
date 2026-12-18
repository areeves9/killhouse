import * as THREE from 'three';
import type { Player } from './player';
import { look } from './look';
import type { Weapon } from './weapon';
import type { Door, Level, Target } from './level';
import type { Input } from './input';
import type { Health } from './combat';
import { PENALTY, type RunScore, type RunTracker } from './run';

const $ = (id: string) => document.getElementById(id)!;
/** Seconds as m:ss.cc */
/** Seconds the damage flash takes to fade. */
const DAMAGE_FADE = 0.7;
const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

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
    timer: $('timer'),
    runmsg: $('runmsg'),
    results: $('results'),
    health: $('health'),
    healthFill: $('healthfill'),
    healthText: $('healthtext'),
    damage: $('damage'),
    damageArrow: $('damagearrow'),
  };
  /** Seconds left on the damage flash (0 = hidden). */
  private damageLeft = 0;
  private frames = 0;
  private fpsTime = 0;
  private fps = 0;
  /** Spread as drawn: eased toward the real value so the pips glide instead of jumping. */
  private shownSpread = 0;

  /** Health readout and bar. */
  updateHealth(health: Health): void {
    const frac = Math.max(0, Math.min(1, health.hp / health.max));
    this.el.healthFill.style.width = `${frac * 100}%`;
    this.el.healthFill.style.background = frac <= 0.3 ? '#e33' : frac <= 0.6 ? '#fc6' : '#6c6';
    this.el.healthText.textContent = String(Math.max(0, Math.ceil(health.hp)));
  }

  /**
   * Red vignette pulse plus an arrow toward the shooter.
   * `fromAngleRad` is relative to the camera's facing: 0 = straight ahead (arrow at top of screen),
   * positive = to the right (clockwise), so PI/2 = right, PI = behind, -PI/2 = left.
   */
  damage(fromAngleRad: number): void {
    this.damageLeft = DAMAGE_FADE;
    this.el.damageArrow.style.transform = `translate(-50%, -50%) rotate(${fromAngleRad}rad) translateY(-150px)`;
    this.el.damage.style.opacity = '1';
  }

  /** Run timer, status line, and the results card. */
  updateRun(
    run: RunTracker,
    state: { result: RunScore | null; newBest: boolean; best: number | null },
    course: Target[],
    input: Input,
  ): void {
    const best = state.best === null ? '' : `best ${fmt(state.best)}`;
    const hostiles = course.filter((t) => !t.friendly);
    const resetKey = input.usingPad ? 'Touchpad' : 'T';
    this.el.timer.style.display = run.phase === 'idle' ? 'none' : 'block';
    this.el.timer.textContent = fmt(run.time);
    this.el.runmsg.textContent =
      run.phase === 'ready'
        ? `Leave the start pad to begin   ${best}`
        : run.phase === 'running'
          ? `hostiles ${hostiles.filter((t) => t.hit).length}/${hostiles.length}   ${best}`
          : run.phase === 'idle'
            ? 'Free practice — step on the START pad for a timed run'
            : '';

    const r = state.result;
    this.el.results.style.display = run.phase === 'finished' && r ? 'block' : 'none';
    if (r && run.phase === 'finished' && this.shownResult !== r) {
      this.shownResult = r;
      if (r.dead) {
        this.el.results.innerHTML =
          `<h2 class="kia">KIA</h2>` +
          `<p>Time ${fmt(r.time)}</p>` +
          `<p class="hint">Walk back to the START pad to run again · ${resetKey} for free practice</p>`;
        return;
      }
      const row = (label: string, n: number, each: number) =>
        `<tr><td>${label}</td><td>${n} × ${each}s</td><td>+${(n * each).toFixed(2)}</td></tr>`;
      this.el.results.innerHTML =
        `<h2>RUN COMPLETE</h2><table>` +
        `<tr><td>Time</td><td></td><td>${fmt(r.time)}</td></tr>` +
        row('Missed hostiles', r.missedHostiles, PENALTY.missedHostile) +
        row('Friendly hits', r.friendliesHit, PENALTY.friendlyHit) +
        row('Wasted shots', r.wastedShots, PENALTY.wastedShot) +
        `<tr class="total"><td>Total</td><td></td><td>${fmt(r.total)}</td></tr></table>` +
        `<p class="${state.newBest ? 'best' : ''}">${state.newBest ? 'NEW BEST' : best}</p>` +
        `<p class="hint">Walk back to the START pad to run again · ${resetKey} for free practice</p>`;
    }
  }
  private shownResult: RunScore | null = null;

  update(dt: number, player: Player, weapon: Weapon, level: Level, input: Input, door?: Door): void {
    if (this.damageLeft > 0) {
      this.damageLeft = Math.max(0, this.damageLeft - dt);
      this.el.damage.style.opacity = String(this.damageLeft / DAMAGE_FADE);
    }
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
      `${this.fps} fps  ${input.usingPad ? 'controller' : 'keyboard/mouse'}  look: ${look.mode} (L)\n` +
      `spread ${weapon.spread.toFixed(2)}°  speed ${player.speed.toFixed(1)} m/s\n` +
      `hostiles ${st.hostileHits}/${total}  friendly hits ${st.friendlyHits}  accuracy ${acc}%`;
  }
}
