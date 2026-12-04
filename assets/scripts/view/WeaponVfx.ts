import type { Graphics } from 'cc';
import type { ViewFrame, XY, Tier } from '../core/Types';
import { color } from './UI';

type Fx = ViewFrame['effects'][number];
type Shot = ViewFrame['shots'][number];
type Flavor = 'coffee' | 'book' | 'sleeve' | 'shuttle' | 'skewer' | 'pot' | 'mallet' | 'pickaxe';
const tau = Math.PI * 2;
const palettes: Record<Flavor, readonly [string, string, string]> = {
    coffee: ['#5bdbe9', '#ddfdff', '#dc9d76'],
    book: ['#b38eee', '#fcf2d2', '#f0c985'],
    sleeve: ['#fa7bb3', '#ffe3f3', '#ffb58e'],
    shuttle: ['#c2a1ff', '#fff0b2', '#f3b948'],
    skewer: ['#ff7d4b', '#fff0a2', '#ffb45d'],
    pot: ['#8ee0a0', '#e4ffd6', '#eacc97'],
    mallet: ['#ecc06b', '#fff2bf', '#a8795a'],
    pickaxe: ['#ed766b', '#ffd6a7', '#b94351'],
};
const tierHalo = ['#ffffff', '#7ae0ff', '#c18dff', '#ff536f'];
const cap = (x: number) => Math.max(0, Math.min(1, x));
function tone(ink: string, opacity: number) { return color(ink + Math.round(cap(opacity) * 255).toString(16).padStart(2, '0')); }
function style(g: Graphics, ink: string, alpha: number, width: number) {
    g.strokeColor = tone(ink, alpha);
    g.lineWidth = width;
}
function path(g: Graphics, points: readonly XY[]) {
    g.moveTo(points[0].x, points[0].y);
    for (let j = 1; j < points.length; j++) g.lineTo(points[j].x, points[j].y);
}
function line(g: Graphics, x: number, y: number, tx: number, ty: number) { g.moveTo(x, y); g.lineTo(tx, ty); }
function circle(g: Graphics, x: number, y: number, r: number) { g.circle(x, y, Math.max(0.3, r)); }
function point(x: number, y: number, a: number, r: number): XY { return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r }; }
function ellipseArc(g: Graphics, x: number, y: number, r: number, py: number, start: number, end: number, n = 10) {
    const delta = (end - start) / n;
    g.moveTo(x + Math.cos(start) * r, y + Math.sin(start) * r * py);
    for (let i = 1; i <= n; i++) {
        const a = start + delta * i;
        g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * py);
    }
}
function petal(g: Graphics, x: number, y: number, r: number, a: number, flat = .65) {
    const head = point(x, y, a, r), flank = point(x, y, a + Math.PI / 2, r * flat);
    g.moveTo(head.x, head.y); g.lineTo(flank.x, flank.y);
    g.lineTo(2 * x - head.x, 2 * y - head.y); g.lineTo(2 * x - flank.x, 2 * y - flank.y); g.close();
}
function fleck(g: Graphics, kind: Flavor, x: number, y: number, s: number, a: number) {
    if (kind === 'coffee') {
        petal(g, x, y, s, a, .86);
    } else if (kind === 'book') {
        const p = point(x, y, a, s), q = point(x, y, a + Math.PI / 2, s * .67);
        g.moveTo(p.x + q.x - x, p.y + q.y - y);
        g.lineTo(p.x - q.x + x, p.y - q.y + y);
        g.lineTo(3 * x - p.x - q.x, 3 * y - p.y - q.y);
        g.lineTo(q.x - p.x + x, q.y - p.y + y);
        g.close();
    } else if (kind === 'sleeve' || kind === 'shuttle' || kind === 'pickaxe') {
        petal(g, x, y, s, a, kind === 'sleeve' ? .42 : kind === 'shuttle' ? .26 : .55);
    } else if (kind === 'mallet') {
        g.roundRect(x - s * .66, y - s * .44, s * 1.32, s * .88, Math.max(1, s * .20));
    } else circle(g, x, y, s * .64);
}
function motes(g: Graphics, kind: Flavor, ink: string, f: Fx, age: number, radius: number, opacity: number, amount: number, rotation = 0) {
    g.fillColor = tone(ink, opacity);
    for (let i = 0; i < amount; i++) {
        const a = i * tau / amount + rotation + f.id * .67;
        const p = point(f.x, f.y, a, radius * (.60 + .36 * ((i * 7) % 5) / 4));
        const size = ((i % 3) + 2) * (1 - age * .58);
        fleck(g, kind, p.x, p.y, size, a);
    }
    g.fill();
}
function ray(g: Graphics, f: Fx, ink: string, accent: string, age: number) {
    const dx = f.toX - f.x, dy = f.toY - f.y, actual = Math.hypot(dx, dy);
    if (actual < 1) return;
    const alpha = (1 - age) ** .55;
    const x = dx / actual, y = dy / actual;
    if (f.kind === 'beam') {
        style(g, ink, .26 * alpha, Math.max(1, f.radius * 2.2 * (1 - age * .75)));
        line(g, f.x, f.y, f.toX, f.toY); g.stroke();
        style(g, accent, .96 * alpha, Math.max(1, f.radius * .70 * (1 - age * .75)));
        line(g, f.x, f.y, f.toX, f.toY); g.stroke();
        g.fillColor = tone(ink, alpha * .88);
        for (let i = 1; i <= 24; i++) {
            const distance = (i * 74 + age * 66);
            if (distance >= actual) break;
            const side = (i % 2 ? 1 : -1) * f.radius * (.7 + age);
            petal(g, f.x + x * distance - y * side, f.y + y * distance + x * side, 4.6 * (1 - age * .5), Math.atan2(y, x) + .3, .8);
        }
        g.fill();
        return;
    }
    // The two silk strands weave over each other along the true chain link.
    const count = Math.max(4, Math.min(24, Math.ceil(actual / 9)));
    for (let strand = 0; strand < 2; strand++) {
        style(g, strand ? ink : accent, .89 * alpha, strand ? 1.4 : f.tier === 4 ? 3.4 : 2.4);
        for (let i = 0; i <= count; i++) {
            const t = i / count;
            const sway = Math.sin(t * Math.PI) * Math.sin(t * 13.7 - age * 6.5 + strand * Math.PI) * (3 + f.tier);
            const a = f.x + x * actual * t - y * sway, b = f.y + y * actual * t + x * sway;
            if (i === 0) g.moveTo(a, b); else g.lineTo(a, b);
        }
        g.stroke();
    }
    g.fillColor = tone(accent, alpha);
    for (let j = 1; j <= f.tier + 1; j++) {
        const t = (j / (f.tier + 2) + age * .62) % 1;
        petal(g, f.x + dx * t, f.y + dy * t, 4 + f.tier * .4, Math.atan2(y, x), .45);
    }
    g.fill();
}

/** Returns false for other effects (enemy telegraphs, ability sounds, pickups). */
export function drawWeaponFx(g: Graphics, f: Fx): boolean {
    const kind = f.weaponId as Flavor;
    if (!Object.prototype.hasOwnProperty.call(palettes, kind)) return false;
    const [ink, light, detail] = palettes[kind];
    const life = cap(f.left / f.duration), age = 1 - life, opacity = life ** .62;
    const x = f.x, y = f.y, radius = f.radius;
    if (f.kind === 'beam' || f.kind === 'link') {
        ray(g, f, ink, f.kind === 'link' ? detail : light, age);
        return true;
    }
    if (f.kind === 'slash') {
        const a = Math.atan2(f.toY - y, f.toX - x);
        const r = radius * (.93 + age * .07);
        const width = kind === 'book' ? 1.72 : 1.83;
        const lo = a - width, hi = a + width;
        style(g, ink, opacity * .32, 12 + f.tier * 1.3);
        g.arc(x, y, r, lo, hi, false); g.stroke();
        style(g, light, opacity * .96, 2.2 + f.tier * .52);
        g.arc(x, y, r, lo + .11, hi - .11, false); g.stroke();
        g.fillColor = tone(detail, opacity);
        for (let i = 0; i < 5 + f.tier; i++) {
            const theta = lo + (hi - lo) * (i + .47) / (5 + f.tier);
            const p = point(x, y, theta, r * (.84 + (i % 3) * .11) + age * 9);
            fleck(g, kind, p.x, p.y, 4 + (i % 3), theta + .57);
        }
        g.fill();
        if (kind === 'book') {
            // A trail of page corners inside the swing, not a generic second slash.
            style(g, detail, opacity * .58, 1.7);
            for (let i = -2; i <= 2; i++) {
                const b = a + i * .37;
                const p = point(x, y, b, r * .69), q = point(x, y, b - .084, r * .79), q2 = point(x, y, b + .1, r * .80);
                path(g, [q, p, q2]);
            }
            g.stroke();
        } else {
            style(g, detail, opacity * .85, 1.7);
            for (let i = -2; i <= 2; i++) {
                const b = a + i * .48;
                const p = point(x, y, b, r * .85), q = point(x, y, b + .09, r * .94), q2 = point(x, y, b + .03, r * 1.02);
                path(g, [p, q, q2]);
            }
            g.stroke();
        }
        return true;
    }
    if (f.kind === 'ward') {
        style(g, ink, opacity * .45, 5);
        ellipseArc(g, x, y, radius, .95, age, tau + age, 42); g.stroke();
        g.fillColor = tone(detail, opacity * .9);
        for (let n = 0; n < 8; n++) {
            const a = n * tau / 8 - age * .38;
            const p = point(x, y, a, radius * .91);
            fleck(g, kind, p.x, p.y, 8, a + .8);
        }
        g.fill(); return true;
    }
    if (f.kind === 'zone') {
        const alpha = Math.min(1, life * 4);
        g.fillColor = tone(ink, (kind === 'pot' ? .18 : .11) * alpha);
        circle(g, x, y, radius); g.fill();
        style(g, ink, alpha * .71, kind === 'pot' ? 2.4 : 2.0);
        circle(g, x, y, radius); g.stroke();
        if (kind === 'pot') {
            // Cauldron steam unfurls upward from the persistent soup puddle.
            for (let j = 0; j < 4 + f.tier; j++) {
                const a = j * 2.399 + f.id, jump = (age * 3 + .297 * j) % 1;
                const c = point(x, y, a, radius * (.26 + (j % 3) * .20));
                const u = c.x + Math.sin(a + age * 9) * 4, v = c.y + jump * 24 + 3;
                style(g, j % 2 ? light : detail, Math.sin(jump * Math.PI) * alpha * .8, 2);
                g.moveTo(u, v); g.bezierCurveTo(u - 8, v + 4, u + 8, v + 9, u + 2, v + 14); g.stroke();
            }
        } else {
            motes(g, kind, light, f, 0, radius * .88, alpha * .84, 9, age * 1.7);
        }
        return true;
    }
    const r = radius * (.33 + .67 * age);
    if (kind === 'mallet' && f.kind === 'ring') {
        // A wood-struck gong waveform and radiating marks that stop on the actual AoE boundary.
        for (let i = 0; i < 3; i++) {
            const r2 = r - i * 9;
            if (r2 < 2) continue;
            style(g, i === 0 ? light : ink, opacity * (1 - .22 * i), 3.5 - i * .69);
            circle(g, x, y, r2); g.stroke();
        }
        style(g, detail, opacity * .89, 2.3);
        for (let i = 0; i < 6; i++) {
            const a = i * tau / 6 + f.id;
            const p = point(x, y, a, r * .37), q = point(x, y, a + .12, r * .60), s = point(x, y, a + .07, r * .84);
            path(g, [p, q, s]);
        }
        g.stroke();
    } else if (kind === 'pickaxe' && f.kind === 'ember') {
        style(g, light, opacity * .88, 3.8);
        circle(g, x, y, r); g.stroke();
        style(g, ink, opacity * .84, 3.8);
        for (let i = 0; i < 7; i++) {
            const a = i * tau / 7 + f.id;
            path(g, [point(x, y, a, r * .18), point(x, y, a + .14, r * .47),
                point(x, y, a - .035, r * .69), point(x, y, a + .07, r)]);
        }
        g.stroke();
    } else if (kind === 'sleeve') {
        for (let i = 0; i < 3; i++) {
            const theta = f.id + i * 2.095 + age * 1.7;
            style(g, i === 1 ? light : ink, opacity * .88, 2.6 + f.tier * .45);
            ellipseArc(g, x, y, r * (.72 + i * .12), .85, theta, theta + 1.67); g.stroke();
        }
    } else if (f.kind === 'ember') {
        g.fillColor = tone(ink, opacity * .22);
        circle(g, x, y, r); g.fill();
        for (let i = 0; i < 7; i++) {
            const a = i * tau / 7 + f.id;
            const p = point(x, y, a, r * .92), q = point(x, y, a - .15, r * .44);
            style(g, i % 2 === 0 ? light : detail, opacity, 3.1);
            g.moveTo(q.x, q.y); g.quadraticCurveTo((x + p.x) * .5, y + r * .42, p.x, p.y); g.stroke();
        }
    } else if (kind === 'coffee') {
        style(g, light, opacity, 2);
        for (let i = 0; i < 6; i++) {
            const a = i * tau / 6 + f.id;
            const p = point(x, y, a, r * .55), q = point(x, y, a, r);
            line(g, p.x, p.y, q.x, q.y);
        }
        g.stroke();
    } else if (kind === 'shuttle') {
        style(g, detail, opacity * .9, 1.7);
        petal(g, x, y, r * .81, age * 1.6 + f.id, .42); g.stroke();
    } else {
        style(g, light, opacity, 2.5);
        ellipseArc(g, x, y, r, .68, f.id, f.id + Math.PI * 1.36); g.stroke();
    }
    motes(g, kind, kind === 'coffee' ? light : detail, f, age, r * 1.16, opacity, 4 + f.tier * 2);
    return true;
}

export function drawWeaponHalo(g: Graphics, weaponId: string, at: XY, r: number, tier: Tier, t: number, seed: number): void {
    if (tier === 1 || !Object.prototype.hasOwnProperty.call(palettes, weaponId)) return;
    const kind = weaponId as Flavor;
    const [ink, light, detail] = palettes[kind], a = t * (tier === 4 ? 2.9 : 1.8) + seed, halo = tierHalo[tier - 1];
    const pulse = 1 + .055 * Math.sin(t * 7 + seed);
    const rr = r * pulse;
    style(g, halo, tier === 4 ? .35 : .22, tier + 1.7);
    ellipseArc(g, at.x, at.y, rr * 1.20, .82, a, a + Math.PI * 1.16);
    if (tier > 2) ellipseArc(g, at.x, at.y, rr * 1.05, .87, -a, -a + Math.PI * 1.26);
    g.stroke();
    style(g, ink, tier === 4 ? .82 : .59, tier > 2 ? 2.1 : 1.45);
    ellipseArc(g, at.x, at.y, rr * 1.21, .82, a + .09, a + Math.PI * 1.16);
    g.stroke();
    g.fillColor = tone(tier === 4 ? detail : light, tier === 2 ? .75 : .96);
    for (let j = 0; j < tier - 1; j++) {
        const o = a + j * (tau / (tier - 1));
        const p = point(at.x, at.y, o, rr * (1.24 + (j % 2) * .13));
        fleck(g, kind, p.x, at.y + (p.y - at.y) * .82, tier + .8, o);
    }
    g.fill();
}

/** Projectiles already have art. This adds motion trails behind it, even when art is loaded. */
export function drawWeaponTrail(g: Graphics, shot: Shot, x: number, y: number, r: number, t: number): void {
    if (!Object.prototype.hasOwnProperty.call(palettes, shot.weaponId)) return;
    const kind = shot.weaponId as Flavor;
    const [ink, light, detail] = palettes[kind];
    const a = Math.atan2(shot.vy, shot.vx), nx = Math.cos(a), ny = Math.sin(a);
    const fly = Math.max(0, Math.min(1, (shot.lifetime - shot.remaining) * 12));
    if (fly <= 0) return;
    const count = 1 + shot.tier, length = Math.max(14, r * 2.5) * (1 + (shot.tier - 1) * .21) * fly;
    if (kind === 'sleeve' || kind === 'shuttle') {
        const phase = t * 22 + shot.id;
        const step = (extra: number, amt: number) => {
            const wobble = Math.sin(phase - amt * 6.1 + extra) * (kind === 'sleeve' ? 10.3 : 5) * amt * fly;
            return { x: x - nx * amt * length - ny * wobble, y: y - ny * amt * length + nx * wobble };
        };
        for (let strand = 0; strand < 2; strand++) {
            style(g, strand ? detail : ink, .80 - .14 * strand, (kind === 'sleeve' ? 4.1 : 2.1) - strand);
            g.moveTo(x, y);
            for (let i = 1; i <= 8; i++) { const p = step(strand * Math.PI, i / 8); g.lineTo(p.x, p.y); }
            g.stroke();
        }
    } else {
        if (kind === 'skewer' || kind === 'pickaxe') {
            style(g, ink, .29 + shot.tier * .09, r * .64);
            line(g, x - nx * r * .25, y - ny * r * .25, x - nx * length, y - ny * length); g.stroke();
        }
        g.fillColor = tone(shot.tier > 2 ? light : detail, .69);
        for (let j = 0; j < count; j++) {
            const u = (j / count + t * (kind === 'pot' ? 2.8 : 5) + (shot.id % 7) * .11) % 1;
            const lat = (j % 2 === 0 ? 1 : -1) * ((j % 3) + 1) * 2.4 * fly;
            const xx = x - nx * length * (.29 + u * .81) - ny * lat;
            const yy = y - ny * length * (.29 + u * .81) + nx * lat + (kind === 'pot' ? u * 9 : 0);
            fleck(g, kind, xx, yy, (3.0 + shot.tier * .5) * (.9 - .62 * u), a + t * 2);
        }
        g.fill();
    }
}

