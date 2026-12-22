// Updraft: your touch is your altitude. Each key press sets how high the comet flies (velocity mapped to height);
// stop playing and it sinks. Thread gates marked with dynamics, pp to ff.

import { t } from '../../core/i18n';
import * as THREE from 'three';
import type { GameCtx, ModeController } from '../../game/context';
import type { NoteEvent } from '../../input/hub';
import { ArcadeBase, arcadeHud, farScale } from './common';
import { DYNAMICS } from '../../music/theory';
import { canvasTexture, textCanvas } from '../../stage/labels';
import { PALETTE } from '../../core/palette';
import { damp, linRgb, rng } from '../../core/math';

interface Gate {
  y: number;
  z: number;
  mark: string;
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  done: boolean;
}

const RUN_SECONDS = 90;
const GLIDER_Z = -2.2;
const AMBER = linRgb(PALETTE.rightHand, 1.5);
const yForVel = (v: number): number => 1 + (v / 127) * 8.5;

export class Updraft extends ArcadeBase implements ModeController {
  readonly kind = 'arcade';
  private glider: THREE.Group;
  private light: THREE.PointLight;
  private y = 1.2;
  private target = 1.2;
  private lastNote = -Infinity;
  private gates: Gate[] = [];
  private spawnIn = 2.5;
  private speed = 8;
  private markIdx = 2;
  private time = 0;
  private remaining = RUN_SECONDS;
  private passed = 0;
  private rand = rng((Date.now() >> 5) & 0xffff);
  private ringGeo = new THREE.TorusGeometry(1.25, 0.07, 12, 64);
  private lastVel = 0;

  constructor(ctx: GameCtx) {
    super(ctx, 'updraft', 0);
    this.shared.add(this.ringGeo);
    arcadeHud.set({ prompt: t('Soft is low, loud is high. Keep playing to stay up.'), time: RUN_SECONDS, meter: 0 });
    this.glider = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 1.3, 5),
      new THREE.MeshStandardMaterial({ color: PALETTE.ink, roughness: 0.6 }),
    );
    body.rotation.x = -Math.PI / 2;
    this.glider.add(body);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.04, 0.42), new THREE.MeshStandardMaterial({ color: PALETTE.inkSoft, roughness: 0.7 }));
    wing.position.z = 0.2;
    this.glider.add(wing);
    this.light = new THREE.PointLight(PALETTE.paper, 0, 10, 1.6);
    this.glider.add(this.light);
    this.glider.position.set(0, this.y, GLIDER_Z);
    ctx.stage.world.add(this.glider);
    ctx.stage.focus(48, 84, 30);
  }

  private spawn(): void {
    const step = this.level < 3 ? 1 : this.level < 5 ? 2 : 3;
    const jump = Math.floor(this.rand() * (step * 2 + 1)) - step;
    this.markIdx = Math.max(0, Math.min(DYNAMICS.length - 1, this.markIdx + (jump === 0 ? (this.rand() < 0.5 ? -1 : 1) : jump)));
    const d = DYNAMICS[this.markIdx];
    const y = yForVel((d.lo + d.hi) / 2);
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: PALETTE.ink, toneMapped: false, fog: false });
    group.add(new THREE.Mesh(this.ringGeo, mat));
    const c = textCanvas(d.mark, { px: 120, weight: 700, color: PALETTE.ivory, glow: PALETTE.brass, glowBlur: 20, italic: true });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTexture(c), transparent: true, depthWrite: false, toneMapped: false, fog: false }));
    sp.scale.set((1.3 * c.width) / c.height, 1.3, 1);
    // beside the ring: above it, the mark of a high gate would be off the top of the screen
    sp.position.set(2.3, 0, 0);
    group.add(sp);
    // a line down to the page, so the height of the gate and the distance to it can be read
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -1.25, 0), new THREE.Vector3(0, -y, 0)]), new THREE.LineBasicMaterial({ color: PALETTE.octave, toneMapped: false, fog: false })));
    group.position.set(0, y, -66);
    this.ctx.stage.world.add(group);
    this.gates.push({ y, z: -66, mark: d.mark, group, mat, done: false });
  }

  noteOn(e: NoteEvent): void {
    if (this.over || performance.now() < this.readyAt) return;
    this.target = yForVel(e.vel);
    this.lastNote = this.time;
    this.lastVel = e.vel;
    this.ctx.stage.fx.burst(this.glider.position.x, this.glider.position.y - 0.3, GLIDER_Z + 0.4, AMBER, 10, 0.5);
  }

  noteOff(): void {}

  update(dt: number, now: number): void {
    dt = this.step(dt, now);
    this.time += dt;
    this.rules(this.over ? 0 : dt, this.speed);
    if (!this.over) {
      this.remaining -= dt;
      if (this.remaining <= 0) {
        this.remaining = 0;
        this.gameOver(t('{n} gates in {s} s', { n: this.passed, s: RUN_SECONDS }));
      }
      if (this.time - this.lastNote > 0.35) this.target = Math.max(1, this.target - 1.6 * dt);
      this.spawnIn -= dt;
      if (this.spawnIn <= 0) {
        this.spawn();
        this.spawnIn = Math.max(1.1, 2.6 - this.level * 0.2) * (0.8 + this.rand() * 0.4);
      }
    }
    this.y = damp(this.y, this.target, 7, dt);
    this.glider.position.set(Math.sin(this.time * 0.9) * 0.35, this.y + Math.sin(this.time * 3) * 0.05, GLIDER_Z);
    this.glider.rotation.z = Math.sin(this.time * 0.9) * 0.18;
    this.glider.rotation.x = THREE.MathUtils.clamp((this.target - this.y) * 0.25, -0.5, 0.5);
    if (dt > 0 && Math.random() < 0.6) this.ctx.stage.fx.ember(this.glider.position.x, this.glider.position.y, GLIDER_Z + 0.7, AMBER);

    const keep: Gate[] = [];
    for (const g of this.gates) {
      if (!this.over) g.z += this.speed * dt;
      g.group.position.z = g.z;
      g.group.scale.setScalar(farScale(g.z, 66, 0.5));
      if (!g.done && g.z >= GLIDER_Z) {
        g.done = true;
        const ok = Math.abs(this.y - g.y) < 1.15;
        if (ok) {
          this.passed++;
          this.combo++;
          this.score += Math.round(100 * (1 + Math.min(this.combo, 20) * 0.1));
          this.ctx.stage.fx.ring(0, g.y, g.z, AMBER, 3, 0.5, false);
          this.ctx.stage.fx.explode(g.group.position, AMBER, 50, 0.6);
          this.ctx.stage.kick(0.25);
          if (this.passed % 8 === 0) {
            this.level++;
            this.speed *= 1.08;
            this.flash(t('Level {n}', { n: this.level }), 'info');
            this.ctx.sfx.levelUp();
          }
        } else {
          this.combo = 0;
          this.flash(t('{mark} missed', { mark: g.mark }), 'bad');
          this.ctx.sfx.fail();
          g.mat.color.set(PALETTE.red);
        }
      }
      if (g.z > 6) {
        this.discard(g.group);
        continue;
      }
      keep.push(g);
    }
    this.gates = keep;
    this.hud(now, { time: Math.ceil(this.remaining), meter: this.lastVel / 127 });
  }

  dispose(): void {
    this.disposeBase();
    this.ringGeo.dispose();
  }
}
