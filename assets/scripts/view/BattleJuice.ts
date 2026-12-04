import { Graphics } from 'cc';
import type { ArenaData, ViewFrame, XY } from '../core/Types';
import { clamp } from '../core/Rules';
import { colorAlpha } from './UI';
import { JuiceSettings } from './JuiceSettings';

interface Particle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    maxLife: number;
    size: number;
    ink: string;
    kind: 'spark' | 'dot' | 'shard';
    gravity: number;
    drag: number;
}

interface Wave {
    x: number;
    y: number;
    from: number;
    to: number;
    life: number;
    maxLife: number;
    ink: string;
    width: number;
}

interface Mote {
    x: number;
    y: number;
    phase: number;
    speed: number;
    size: number;
    ink: string;
}

const MAX_PARTICLES = 240;
const MAX_WAVES = 28;

/**
 * 程序化战斗反馈层，灵感来自 pixelfx 的代码粒子、PrimeTween 的 trauma shake、
 * Kino 的暗角/闪光和 sprite-glow 的叠层辉光。所有内容都画在已有 Graphics 上，
 * 不新增 DrawCall，也不改权威世界。
 */
export class BattleJuice {
    private readonly particles: Particle[] = [];
    private readonly waves: Wave[] = [];
    private readonly motes: Mote[] = [];
    private particleCursor = 0;
    private waveCursor = 0;
    private width = 1080;
    private height = 1920;

    constructor(private readonly marks: Graphics, private readonly fx: Graphics) { }

    reset(arena: ArenaData): void {
        this.width = arena.width;
        this.height = arena.height;
        this.particles.length = 0;
        this.waves.length = 0;
        this.motes.length = 0;
        this.particleCursor = 0;
        this.waveCursor = 0;
        const inks = ['#79f2d3', '#ffd166', '#c894ff', '#78d8ff'];
        for (let i = 0; i < 44; i++) {
            this.motes.push({
                x: (Math.random() - .5) * this.width,
                y: (Math.random() - .5) * this.height,
                phase: Math.random() * Math.PI * 2,
                speed: 5 + Math.random() * 13,
                size: 1.1 + Math.random() * 2.2,
                ink: inks[i % inks.length],
            });
        }
    }

    /** 场地微尘：让静态背景有呼吸感，同时不遮挡角色。 */
    ambient(frame: ViewFrame, dt: number): void {
        if (JuiceSettings.particles < .2) return;
        const g = this.marks;
        for (const mote of this.motes) {
            mote.y += mote.speed * dt;
            mote.phase += dt * .7;
            if (mote.y > this.height / 2 + 16) {
                mote.y = -this.height / 2 - 16;
                mote.x = (Math.random() - .5) * this.width;
            }
            const x = mote.x + Math.sin(mote.phase + frame.time * .55) * 8;
            g.fillColor = colorAlpha(mote.ink, .10 + .09 * (0.5 + 0.5 * Math.sin(mote.phase * 2)));
            g.circle(x, mote.y, mote.size);
            g.fill();
        }
    }

    impact(x: number, y: number, ink: string, power = 1, crit = false): void {
        const q = JuiceSettings.particles;
        if (q < .2) return;
        const count = Math.round((crit ? 18 : 7) * power * q);
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = (55 + Math.random() * (crit ? 220 : 130)) * Math.sqrt(power);
            this.addParticle({
                x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
                life: .16 + Math.random() * (crit ? .34 : .18), maxLife: .5,
                size: (crit ? 2.6 : 1.8) + Math.random() * (crit ? 4.4 : 2.6), ink,
                kind: i % 4 === 0 ? 'shard' : 'spark', gravity: 260, drag: 2.2,
            });
        }
        this.wave(x, y, 7, crit ? 92 : 46, crit ? .42 : .26, ink, crit ? 3.4 : 2);
        if (crit) this.wave(x, y, 20, 128, .52, '#fff4c9', 1.6);
    }

    hurt(x: number, y: number): void {
        this.wave(x, y, 10, 82, .32, '#ff4d6d', 3.4);
        this.wave(x, y, 6, 52, .22, '#ffd6e0', 1.8);
        const q = JuiceSettings.particles;
        if (q < .2) return;
        const count = Math.round(12 * q);
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 75 + Math.random() * 170;
            this.addParticle({
                x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
                life: .18 + Math.random() * .22, maxLife: .42,
                size: 2.2 + Math.random() * 3.2, ink: i % 3 === 0 ? '#ffffff' : '#ff6b8b',
                kind: i % 3 === 0 ? 'shard' : 'spark', gravity: 200, drag: 2.2,
            });
        }
    }

    death(x: number, y: number, ink: string, big = false): void {
        const q = JuiceSettings.particles;
        if (q < .2) return;
        const count = Math.round((big ? 42 : 15) * q);
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = (45 + Math.random() * (big ? 260 : 140));
            this.addParticle({
                x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - (big ? 30 : 8),
                life: .28 + Math.random() * (big ? .9 : .38), maxLife: 1.2,
                size: (big ? 3 : 2) + Math.random() * (big ? 7 : 3.5), ink,
                kind: i % 3 === 0 ? 'shard' : 'dot', gravity: big ? 170 : 230, drag: 1.4,
            });
        }
        this.wave(x, y, big ? 18 : 8, big ? 220 : 60, big ? .8 : .36, ink, big ? 5 : 2.2);
        if (big) this.wave(x, y, 40, 310, 1.05, '#ffe9b8', 2.6);
    }

    muzzle(x: number, y: number, angle: number, ink: string): void {
        const q = JuiceSettings.particles;
        if (q < .2) return;
        for (let i = 0; i < Math.round(4 * q); i++) {
            const a = angle + (Math.random() - .5) * .75;
            const speed = 80 + Math.random() * 130;
            this.addParticle({
                x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
                life: .08 + Math.random() * .1, maxLife: .18, size: 1.4 + Math.random() * 2.2,
                ink, kind: 'spark', gravity: 0, drag: 3.5,
            });
        }
        this.wave(x, y, 2, 26, .16, ink, 1.2);
    }

    dust(x: number, y: number, dir: number): void {
        const q = JuiceSettings.particles;
        if (q < .2) return;
        for (let i = 0; i < Math.round(2 * q + .5); i++) {
            this.addParticle({
                x: x + (Math.random() - .5) * 14, y: y - 8,
                vx: -dir * (10 + Math.random() * 22), vy: 5 + Math.random() * 12,
                life: .22 + Math.random() * .2, maxLife: .42, size: 2 + Math.random() * 3,
                ink: '#a7c8c8', kind: 'dot', gravity: -10, drag: 2.6,
            });
        }
    }

    spawn(x: number, y: number, ink: string): void {
        this.wave(x, y, 4, 58, .45, ink, 2);
        const q = JuiceSettings.particles;
        if (q < .2) return;
        for (let i = 0; i < Math.round(6 * q); i++) {
            this.addParticle({
                x: x + (Math.random() - .5) * 26, y: y - 14,
                vx: (Math.random() - .5) * 38, vy: 25 + Math.random() * 70,
                life: .2 + Math.random() * .28, maxLife: .5, size: 1.5 + Math.random() * 2.4,
                ink, kind: 'dot', gravity: 40, drag: 1.2,
            });
        }
    }

    pickup(x: number, y: number, ink: string): void {
        const q = JuiceSettings.particles;
        if (q < .2) return;
        for (let i = 0; i < Math.round(4 * q); i++) {
            const a = Math.random() * Math.PI * 2, speed = 30 + Math.random() * 55;
            this.addParticle({
                x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 30,
                life: .18 + Math.random() * .2, maxLife: .4, size: 1.4 + Math.random() * 1.8,
                ink, kind: 'dot', gravity: -40, drag: 2,
            });
        }
        this.wave(x, y, 3, 30, .25, ink, 1);
    }

    ult(x: number, y: number, ink: string): void {
        this.wave(x, y, 4, 185, .34, '#ffffff', 4.5);
        this.wave(x, y, 12, 330, .85, ink, 6);
        this.wave(x, y, 30, 260, .68, '#ffffff', 2.5);
        this.wave(x, y, 52, 390, 1.05, '#ffd166', 1.8);
        const q = JuiceSettings.particles;
        if (q < .2) return;
        const colors = [ink, '#ffd166', '#ffffff', '#78d8ff', '#ff8fca'];
        for (let i = 0; i < Math.round(58 * q); i++) {
            const a = Math.random() * Math.PI * 2, speed = 70 + Math.random() * 330;
            this.addParticle({
                x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
                life: .35 + Math.random() * .8, maxLife: 1.15,
                size: 2 + Math.random() * 5, ink: colors[i % colors.length],
                kind: i % 3 === 0 ? 'shard' : 'spark', gravity: 30, drag: .9,
            });
        }
    }

    phase(x: number, y: number, ink: string): void {
        this.wave(x, y, 16, 210, .55, '#ff2e4d', 6);
        this.wave(x, y, 40, 280, .9, ink, 5);
        this.wave(x, y, 80, 370, 1.2, '#ffd166', 2);
        const q = JuiceSettings.particles;
        if (q < .2) return;
        for (let i = 0; i < Math.round(34 * q); i++) {
            const a = Math.random() * Math.PI * 2, speed = 60 + Math.random() * 210;
            this.addParticle({
                x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 35,
                life: .3 + Math.random() * .7, maxLife: 1,
                size: 2 + Math.random() * 5, ink: i % 2 ? ink : '#ffe9b8',
                kind: 'shard', gravity: 120, drag: 1.1,
            });
        }
    }

    update(dt: number, time: number): void {
        const g = this.fx;
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.life -= dt;
            if (p.life <= 0) {
                const last = this.particles.length - 1;
                if (i !== last) this.particles[i] = this.particles[last];
                this.particles.pop();
                continue;
            }
            p.vy -= p.gravity * dt;
            const drag = Math.exp(-p.drag * dt);
            p.vx *= drag;
            p.vy *= drag;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            const t = clamp(p.life / p.maxLife, 0, 1);
            const alpha = t > .65 ? 1 : t / .65;
            if (p.kind === 'spark') {
                g.strokeColor = colorAlpha(p.ink, alpha * .85);
                g.lineWidth = Math.max(1, p.size * t * .7);
                g.moveTo(p.x, p.y);
                g.lineTo(p.x - p.vx * .018, p.y - p.vy * .018);
                g.stroke();
            } else if (p.kind === 'shard') {
                const s = Math.max(1, p.size * t);
                g.fillColor = colorAlpha(p.ink, alpha);
                g.moveTo(p.x, p.y + s * 1.7);
                g.lineTo(p.x + s, p.y);
                g.lineTo(p.x, p.y - s * 1.7);
                g.lineTo(p.x - s, p.y);
                g.close();
                g.fill();
            } else {
                g.fillColor = colorAlpha(p.ink, alpha * .8);
                g.circle(p.x, p.y, Math.max(.8, p.size * t));
                g.fill();
            }
        }
        for (let i = this.waves.length - 1; i >= 0; i--) {
            const w = this.waves[i];
            w.life -= dt;
            if (w.life <= 0) {
                const last = this.waves.length - 1;
                if (i !== last) this.waves[i] = this.waves[last];
                this.waves.pop();
                continue;
            }
            const t = 1 - w.life / w.maxLife;
            const ease = 1 - (1 - t) * (1 - t);
            const radius = w.from + (w.to - w.from) * ease;
            const alpha = (1 - t) * (1 - t);
            g.strokeColor = colorAlpha(w.ink, alpha * .8);
            g.lineWidth = Math.max(.6, w.width * (1 - t * .55));
            g.circle(w.x, w.y, Math.max(1, radius));
            g.stroke();
            g.strokeColor = colorAlpha(w.ink, alpha * .28);
            g.lineWidth = Math.max(.6, w.width * 2.4 * (1 - t * .5));
            g.circle(w.x, w.y, Math.max(1, radius));
            g.stroke();
        }
        // 四角刻度替代整圈高亮描边：保留“镜头取景框”的沉浸感，又不抢角色。
        if (JuiceSettings.particles > .6) {
            const pulse = .5 + .5 * Math.sin(time * 1.7);
            const hw = this.width / 2, hh = this.height / 2;
            const inset = 8, len = 58;
            g.strokeColor = colorAlpha('#64efd4', (20 + pulse * 18) / 255);
            g.lineWidth = 2;
            g.moveTo(-hw + inset, hh - inset - len); g.lineTo(-hw + inset, hh - inset); g.lineTo(-hw + inset + len, hh - inset);
            g.moveTo(hw - inset - len, hh - inset); g.lineTo(hw - inset, hh - inset); g.lineTo(hw - inset, hh - inset - len);
            g.moveTo(-hw + inset, -hh + inset + len); g.lineTo(-hw + inset, -hh + inset); g.lineTo(-hw + inset + len, -hh + inset);
            g.moveTo(hw - inset - len, -hh + inset); g.lineTo(hw - inset, -hh + inset); g.lineTo(hw - inset, -hh + inset + len);
            g.stroke();
        }
    }

    private addParticle(p: Particle): void {
        if (this.particles.length >= MAX_PARTICLES) {
            this.particles[this.particleCursor] = p;
            this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
        } else {
            this.particles.push(p);
        }
    }

    private wave(x: number, y: number, from: number, to: number, life: number, ink: string, width: number): void {
        if (JuiceSettings.particles < .2) return;
        const w = { x, y, from, to, life, maxLife: life, ink, width };
        if (this.waves.length >= MAX_WAVES) {
            this.waves[this.waveCursor] = w;
            this.waveCursor = (this.waveCursor + 1) % MAX_WAVES;
        } else {
            this.waves.push(w);
        }
    }
}
