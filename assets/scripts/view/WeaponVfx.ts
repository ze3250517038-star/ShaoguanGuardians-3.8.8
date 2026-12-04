import type { Graphics } from 'cc';
import type { ViewFrame, XY, Tier } from '../core/Types';
import { colorAlpha } from './UI';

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
const tierHalo = ['#ffffff', '#7ae0ff', '#c18dff', '#ff536f'] as const;
const cap = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
function tone(ink: string, opacity: number) { return colorAlpha(ink, cap(opacity)); }
function style(g: Graphics, ink: string, alpha: number, width: number) {
    g.strokeColor = tone(ink, alpha);
    g.lineWidth = width;
}
function line(g: Graphics, x: number, y: number, tx: number, ty: number) { g.moveTo(x, y); g.lineTo(tx, ty); }
function circle(g: Graphics, x: number, y: number, r: number) { g.circle(x, y, Math.max(0.3, r)); }

function ellipseArc(g: Graphics, x: number, y: number, r: number, py: number, start: number, end: number, n = 10) {
    const delta = (end - start) / n;
    g.moveTo(x + Math.cos(start) * r, y + Math.sin(start) * r * py);
    for (let i = 1; i <= n; i++) {
        const a = start + delta * i;
        g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * py);
    }
}

function petal(g: Graphics, x: number, y: number, r: number, a: number, flat = .65) {
    const dx = Math.cos(a) * r, dy = Math.sin(a) * r;
    const fx = -Math.sin(a) * r * flat, fy = Math.cos(a) * r * flat;
    g.moveTo(x + dx, y + dy);
    g.lineTo(x + fx, y + fy);
    g.lineTo(x - dx, y - dy);
    g.lineTo(x - fx, y - fy);
    g.close();
}

function fleck(g: Graphics, kind: Flavor, x: number, y: number, s: number, a: number) {
    if (kind === 'coffee') {
        petal(g, x, y, s, a, .86);
    } else if (kind === 'book') {
        const px = Math.cos(a) * s, py = Math.sin(a) * s;
        const qx = -Math.sin(a) * s * .67, qy = Math.cos(a) * s * .67;
        g.moveTo(x + px + qx, y + py + qy);
        g.lineTo(x + px - qx, y + py - qy);
        g.lineTo(x - px - qx, y - py - qy);
        g.lineTo(x - px + qx, y - py + qy);
        g.close();
    } else if (kind === 'sleeve' || kind === 'shuttle' || kind === 'pickaxe') {
        petal(g, x, y, s, a, kind === 'sleeve' ? .42 : kind === 'shuttle' ? .26 : .55);
    } else if (kind === 'mallet') {
        g.roundRect(x - s * .66, y - s * .44, s * 1.32, s * .88, Math.max(1, s * .20));
    } else {
        circle(g, x, y, s * .64);
    }
}

function motes(g: Graphics, kind: Flavor, ink: string, f: Fx, age: number, radius: number, opacity: number, amount: number, rotation = 0) {
    g.fillColor = tone(ink, opacity);
    for (let i = 0; i < amount; i++) {
        const a = i * tau / amount + rotation + f.id * .67;
        const dist = radius * (.60 + .36 * ((i * 7) % 5) / 4);
        const size = ((i % 3) + 2) * (1 - age * .58);
        fleck(g, kind, f.x + Math.cos(a) * dist, f.y + Math.sin(a) * dist, size, a);
    }
    g.fill();
}

function ray(g: Graphics, f: Fx, ink: string, accent: string, age: number) {
    const dx = f.toX - f.x, dy = f.toY - f.y, actual = Math.hypot(dx, dy);
    if (actual < 1) return;
    const alpha = (1 - age) ** .55;
    const x = dx / actual, y = dy / actual;
    if (f.kind === 'beam') {
        const decay = 1 - age * .75;
        style(g, '#061520', .44 * alpha, Math.max(2, f.radius * 2.55 * decay));
        line(g, f.x, f.y, f.toX, f.toY); g.stroke();
        style(g, ink, .40 * alpha, Math.max(1.5, f.radius * 2.1 * decay));
        line(g, f.x, f.y, f.toX, f.toY); g.stroke();
        style(g, accent, .98 * alpha, Math.max(1.2, f.radius * .78 * decay));
        line(g, f.x, f.y, f.toX, f.toY); g.stroke();
        // Muzzle burst star at origin for instant high-voltage laser read.
        g.fillColor = tone(accent, alpha * .95);
        petal(g, f.x, f.y, f.radius * 1.5 * decay, Math.atan2(y, x), .38);
        petal(g, f.x, f.y, f.radius * 1.15 * decay, Math.atan2(y, x) + Math.PI / 2, .38);
        for (let i = 1; i <= 24; i++) {
            const distance = i * 74 + age * 66;
            if (distance >= actual) break;
            const side = (i % 2 ? 1 : -1) * f.radius * (.7 + age);
            petal(g, f.x + x * distance - y * side, f.y + y * distance + x * side, 4.8 * (1 - age * .5), Math.atan2(y, x) + .3, .8);
        }
        g.fill();
        return;
    }
    // The two silk strands weave over each other along the true chain link.
    const count = Math.max(4, Math.min(24, Math.ceil(actual / 9)));
    const redLink = f.tier === 4;
    for (let strand = 0; strand < 2; strand++) {
        style(g, strand ? ink : accent, .90 * alpha, strand ? (redLink ? 1.8 : 1.4) : (redLink ? 3.8 : 2.3 + f.tier * .25));
        for (let i = 0; i <= count; i++) {
            const t = i / count;
            const sway = Math.sin(t * Math.PI) * Math.sin(t * 13.7 - age * 6.5 + strand * Math.PI) * (3 + f.tier);
            const a = f.x + x * actual * t - y * sway, b = f.y + y * actual * t + x * sway;
            if (i === 0) g.moveTo(a, b); else g.lineTo(a, b);
        }
        g.stroke();
    }
    if (redLink) {
        style(g, '#fff0b2', .72 * alpha, 1.4);
        line(g, f.x, f.y, f.toX, f.toY); g.stroke();
        style(g, '#ff536f', .78 * alpha, 2.2);
        circle(g, f.x, f.y, 6.5 * (1 - age * .4));
        circle(g, f.toX, f.toY, 6.5 * (1 - age * .4));
        g.stroke();
    }
    g.fillColor = tone(accent, alpha);
    const angle = Math.atan2(y, x);
    for (let j = 1; j <= f.tier + 1; j++) {
        const t = (j / (f.tier + 2) + age * .62) % 1;
        petal(g, f.x + dx * t, f.y + dy * t, 4 + f.tier * .45, angle, .45);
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
        style(g, ink, opacity * (.30 + f.tier * .04), 11 + f.tier * 1.8);
        g.arc(x, y, r, lo, hi, false); g.stroke();
        style(g, light, opacity * .96, 2.2 + f.tier * .65);
        g.arc(x, y, r, lo + .11, hi - .11, false); g.stroke();
        if (f.tier >= 2) {
            style(g, f.tier === 4 ? '#ff536f' : detail, opacity * .64, 1.6 + f.tier * .25);
            g.arc(x, y, r * .84, lo + .22, hi - .22, false); g.stroke();
        }
        if (f.tier >= 3) {
            style(g, f.tier === 4 ? '#ffd6a7' : light, opacity * .72, 1.8);
            g.arc(x, y, r * 1.07, lo + .18, hi - .18, false); g.stroke();
        }
        g.fillColor = tone(detail, opacity);
        const fleckCount = 5 + f.tier;
        for (let i = 0; i < fleckCount; i++) {
            const theta = lo + (hi - lo) * (i + .47) / fleckCount;
            const fr = r * (.84 + (i % 3) * .11) + age * 9;
            fleck(g, kind, x + Math.cos(theta) * fr, y + Math.sin(theta) * fr, 4 + (i % 3) + f.tier * .35, theta + .57);
        }
        g.fill();
        if (kind === 'book') {
            // A trail of page corners inside the swing, not a generic second slash.
            style(g, detail, opacity * .64, 1.7);
            for (let i = -2; i <= 2; i++) {
                const b = a + i * .37;
                const b1 = b - .084, b2 = b + .1;
                g.moveTo(x + Math.cos(b1) * r * .79, y + Math.sin(b1) * r * .79);
                g.lineTo(x + Math.cos(b) * r * .69, y + Math.sin(b) * r * .69);
                g.lineTo(x + Math.cos(b2) * r * .80, y + Math.sin(b2) * r * .80);
            }
            g.stroke();
        } else if (kind === 'pickaxe') {
            // Sharp jagged rock-cleave teeth along the pickaxe arc.
            style(g, f.tier === 4 ? '#ffd6a7' : detail, opacity * .88, 2.0);
            for (let i = -2; i <= 2; i++) {
                const b = a + i * .45;
                g.moveTo(x + Math.cos(b - .06) * r * .82, y + Math.sin(b - .06) * r * .82);
                g.lineTo(x + Math.cos(b + .04) * r * 1.08, y + Math.sin(b + .04) * r * 1.08);
                g.lineTo(x + Math.cos(b + .10) * r * .88, y + Math.sin(b + .10) * r * .88);
            }
            g.stroke();
        } else {
            style(g, detail, opacity * .85, 1.7);
            for (let i = -2; i <= 2; i++) {
                const b = a + i * .48;
                g.moveTo(x + Math.cos(b) * r * .85, y + Math.sin(b) * r * .85);
                g.lineTo(x + Math.cos(b + .09) * r * .94, y + Math.sin(b + .09) * r * .94);
                g.lineTo(x + Math.cos(b + .03) * r * 1.02, y + Math.sin(b + .03) * r * 1.02);
            }
            g.stroke();
        }
        return true;
    }

    if (f.kind === 'ward') {
        g.fillColor = tone(ink, opacity * .11);
        circle(g, x, y, radius); g.fill();
        style(g, '#ff536f', opacity * .58, 4.5);
        ellipseArc(g, x, y, radius * 1.02, .95, age, tau + age, 42); g.stroke();
        style(g, light, opacity * .85, 2.0);
        ellipseArc(g, x, y, radius * .86, .95, -age * 1.5, tau - age * 1.5, 36); g.stroke();
        g.fillColor = tone(detail, opacity * .94);
        for (let n = 0; n < 8; n++) {
            const a = n * tau / 8 - age * .38;
            fleck(g, kind, x + Math.cos(a) * radius * .93, y + Math.sin(a) * radius * .93, 8.2, a + .8);
        }
        g.fill();
        return true;
    }

    if (f.kind === 'zone') {
        const alpha = Math.min(1, life * 4);
        const redZone = f.tier === 4;
        g.fillColor = tone(ink, (kind === 'pot' ? (redZone ? .20 : .16) : .13) * alpha);
        circle(g, x, y, radius); g.fill();
        style(g, '#071018', alpha * .46, kind === 'pot' ? 4.2 : 3.6);
        circle(g, x, y, radius); g.stroke();
        style(g, redZone && kind === 'pot' ? '#e4ffd6' : ink, alpha * .78, kind === 'pot' ? 2.4 : 2.0);
        circle(g, x, y, radius); g.stroke();
        if (kind === 'pot') {
            if (redZone) {
                const pulse = .5 + .5 * Math.sin(age * 18);
                style(g, '#ff536f', alpha * (.34 + pulse * .24), 2.2);
                circle(g, x, y, radius * (.90 + pulse * .05)); g.stroke();
                g.fillColor = tone(light, alpha * .55);
                for (let b = 0; b < 5; b++) {
                    const ba = b * 1.256 + f.id;
                    const br = radius * (.35 + ((b * 3) % 5) * .10);
                    const bp = (age * 2.4 + b * .23) % 1;
                    circle(g, x + Math.cos(ba) * br, y + Math.sin(ba) * br, 2.5 + bp * 5);
                }
                g.fill();
            }
            // Cauldron steam unfurls upward from the persistent soup puddle.
            for (let j = 0; j < 4 + f.tier; j++) {
                const a = j * 2.399 + f.id, jump = (age * 3 + .297 * j) % 1;
                const dist = radius * (.26 + (j % 3) * .20);
                const u = x + Math.cos(a) * dist + Math.sin(a + age * 9) * 4;
                const v = y + Math.sin(a) * dist + jump * 24 + 3;
                style(g, j % 2 ? light : detail, Math.sin(jump * Math.PI) * alpha * .84, 2);
                g.moveTo(u, v); g.bezierCurveTo(u - 8, v + 4, u + 8, v + 9, u + 2, v + 14); g.stroke();
            }
        } else if (kind === 'skewer') {
            // Spice-oil fire tongues licking upward inside the burn patch.
            for (let j = 0; j < 7; j++) {
                const a = j * tau / 7 + f.id, flicker = (age * 5 + j * .19) % 1;
                const dist = radius * (.32 + (j % 2) * .34);
                const fx = x + Math.cos(a) * dist, fy = y + Math.sin(a) * dist;
                style(g, j % 2 ? light : ink, Math.sin(flicker * Math.PI) * alpha * .9, 2.2);
                g.moveTo(fx, fy); g.quadraticCurveTo(fx - 4, fy + 8, fx + 2, fy + 14 * flicker + 4); g.stroke();
            }
            motes(g, kind, light, f, 0, radius * .86, alpha * .86, 8, age * 2.1);
        } else {
            motes(g, kind, light, f, 0, radius * .88, alpha * .86, 9, age * 1.7);
        }
        return true;
    }

    const r = radius * (.33 + .67 * age);
    if (kind === 'mallet' && f.kind === 'ring') {
        const rings = f.tier === 4 ? 4 : f.tier >= 2 ? 3 : 2;
        style(g, '#160d04', opacity * .55, 5.2);
        circle(g, x, y, r); g.stroke();
        for (let i = 0; i < rings; i++) {
            const r2 = r - i * 10;
            if (r2 < 2) continue;
            const ringInk = i === 0 ? light : (f.tier === 4 && i === 1 ? '#ff536f' : ink);
            style(g, ringInk, opacity * (1 - .18 * i), 3.6 - i * .55);
            circle(g, x, y, r2); g.stroke();
        }
        const rayCount = f.tier === 4 ? 8 : 6;
        style(g, f.tier === 4 ? light : detail, opacity * .90, f.tier === 4 ? 2.6 : 2.3);
        for (let i = 0; i < rayCount; i++) {
            const a = i * tau / rayCount + f.id;
            g.moveTo(x + Math.cos(a) * r * .37, y + Math.sin(a) * r * .37);
            g.lineTo(x + Math.cos(a + .12) * r * .60, y + Math.sin(a + .12) * r * .60);
            g.lineTo(x + Math.cos(a + .07) * r * .88, y + Math.sin(a + .07) * r * .88);
        }
        g.stroke();
    } else if (kind === 'pickaxe' && f.kind === 'ember') {
        style(g, '#1a0608', opacity * .55, 5.5);
        circle(g, x, y, r); g.stroke();
        style(g, light, opacity * .92, 3.8);
        circle(g, x, y, r); g.stroke();
        if (age < .45) {
            g.fillColor = tone(light, (1 - age / .45) * .45);
            circle(g, x, y, r * .48); g.fill();
        }
        style(g, ink, opacity * .88, 3.8);
        for (let i = 0; i < 7; i++) {
            const a = i * tau / 7 + f.id;
            g.moveTo(x + Math.cos(a) * r * .18, y + Math.sin(a) * r * .18);
            g.lineTo(x + Math.cos(a + .14) * r * .47, y + Math.sin(a + .14) * r * .47);
            g.lineTo(x + Math.cos(a - .035) * r * .69, y + Math.sin(a - .035) * r * .69);
            g.lineTo(x + Math.cos(a + .07) * r, y + Math.sin(a + .07) * r);
        }
        g.stroke();
    } else if (kind === 'sleeve') {
        for (let i = 0; i < 3; i++) {
            const theta = f.id + i * 2.095 + age * 1.7;
            style(g, i === 1 ? light : ink, opacity * .90, 2.6 + f.tier * .45);
            ellipseArc(g, x, y, r * (.72 + i * .12), .85, theta, theta + 1.67); g.stroke();
        }
        if (f.tier === 4) {
            style(g, light, opacity * .72, 2.0);
            circle(g, x, y, r * 1.04); g.stroke();
        }
    } else if (f.kind === 'ember') {
        g.fillColor = tone(ink, opacity * .26);
        circle(g, x, y, r); g.fill();
        style(g, f.tier === 4 ? '#ff536f' : light, opacity * .82, 2.6);
        circle(g, x, y, r); g.stroke();
        for (let i = 0; i < 7; i++) {
            const a = i * tau / 7 + f.id;
            const px = x + Math.cos(a) * r * .92, py = y + Math.sin(a) * r * .92;
            const qx = x + Math.cos(a - .15) * r * .44, qy = y + Math.sin(a - .15) * r * .44;
            style(g, i % 2 === 0 ? light : detail, opacity, 3.1);
            g.moveTo(qx, qy); g.quadraticCurveTo((x + px) * .5, y + r * .42, px, py); g.stroke();
        }
    } else if (kind === 'coffee') {
        style(g, light, opacity, 2 + f.tier * .35);
        for (let i = 0; i < 6; i++) {
            const a = i * tau / 6 + f.id;
            line(g, x + Math.cos(a) * r * .52, y + Math.sin(a) * r * .52, x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        g.stroke();
    } else if (kind === 'shuttle') {
        style(g, detail, opacity * .92, 1.8 + f.tier * .25);
        petal(g, x, y, r * .84, age * 1.6 + f.id, .42); g.stroke();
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
    const [ink, light, detail] = palettes[kind];
    const a = t * (tier === 4 ? 3.2 : 1.9) + seed;
    const halo = tierHalo[tier - 1];
    const pulse = 1 + .06 * Math.sin(t * 7 + seed);
    // Frame cleanly around the weapon sprite (whose visual radius is ~1.22*r) instead of hiding behind it.
    const rr = r * 1.24 * pulse;

    if (tier === 4) {
        style(g, '#16040a', .52, 5.8);
        ellipseArc(g, at.x, at.y, rr * 1.22, .84, a, a + Math.PI * 1.35);
        g.stroke();
    }
    style(g, halo, tier === 4 ? .76 : tier === 3 ? .54 : .44, tier + 1.5);
    ellipseArc(g, at.x, at.y, rr * 1.20, .84, a, a + Math.PI * 1.24);
    if (tier > 2) ellipseArc(g, at.x, at.y, rr * 1.07, .88, -a, -a + Math.PI * 1.32);
    g.stroke();

    style(g, tier === 4 ? '#ffd6a7' : ink, tier === 4 ? .90 : .68, tier > 2 ? 2.2 : 1.5);
    ellipseArc(g, at.x, at.y, rr * 1.22, .84, a + .09, a + Math.PI * 1.20);
    g.stroke();

    g.fillColor = tone(tier === 4 ? detail : light, tier === 2 ? .82 : .98);
    for (let j = 0; j < tier - 1; j++) {
        const o = a + j * (tau / (tier - 1));
        const rad = rr * (1.26 + (j % 2) * .12);
        fleck(g, kind, at.x + Math.cos(o) * rad, at.y + Math.sin(o) * rad * .84, tier + 1.1, o);
    }
    g.fill();
}

/** Projectiles already have art. This adds motion trails behind it, even when art is loaded. */
export function drawWeaponTrail(g: Graphics, shot: Shot, x: number, y: number, r: number, t: number): void {
    if (shot.kind === 'meteor') {
        const fly = Math.max(0, Math.min(1, (shot.lifetime - shot.remaining) * 12));
        if (fly <= 0) return;
        const a = Math.atan2(shot.vy, shot.vx), nx = Math.cos(a), ny = Math.sin(a);
        const len = Math.max(36, r * 2.8) * fly;
        style(g, '#ff536f', .48, r * 1.15);
        line(g, x, y, x - nx * len, y - ny * len); g.stroke();
        style(g, '#ffd6a7', .88, r * .46);
        line(g, x, y, x - nx * len * .78, y - ny * len * .78); g.stroke();
        return;
    }
    if (!Object.prototype.hasOwnProperty.call(palettes, shot.weaponId)) return;
    const kind = shot.weaponId as Flavor;
    const [ink, light, detail] = palettes[kind];
    const a = Math.atan2(shot.vy, shot.vx), nx = Math.cos(a), ny = Math.sin(a);
    const fly = Math.max(0, Math.min(1, (shot.lifetime - shot.remaining) * 12));
    if (fly <= 0) return;
    const count = 1 + shot.tier, length = Math.max(16, r * 2.6) * (1 + (shot.tier - 1) * .24) * fly;

    if (kind === 'sleeve' || kind === 'shuttle') {
        const phase = t * 22 + shot.id;
        for (let strand = 0; strand < 2; strand++) {
            const extra = strand * Math.PI;
            const w = kind === 'sleeve' ? (3.2 + shot.tier * .55 - strand) : (1.9 + shot.tier * .35 - strand * .7);
            style(g, strand ? detail : ink, .84 - .14 * strand, Math.max(1, w));
            g.moveTo(x, y);
            for (let i = 1; i <= 8; i++) {
                const amt = i / 8;
                const wobble = Math.sin(phase - amt * 6.1 + extra) * (kind === 'sleeve' ? 10.5 : 5.4) * amt * fly;
                g.lineTo(x - nx * amt * length - ny * wobble, y - ny * amt * length + nx * wobble);
            }
            g.stroke();
        }
        if (shot.tier >= 3) {
            style(g, light, .82, 1.4);
            line(g, x - nx * r * .2, y - ny * r * .2, x - nx * length * .72, y - ny * length * .72);
            g.stroke();
        }
    } else {
        if (kind === 'skewer' || kind === 'coffee') {
            style(g, '#090e14', .38, r * (.88 + shot.tier * .12));
            line(g, x - nx * r * .25, y - ny * r * .25, x - nx * length, y - ny * length); g.stroke();
            style(g, ink, .36 + shot.tier * .10, r * (.66 + shot.tier * .10));
            line(g, x - nx * r * .25, y - ny * r * .25, x - nx * length, y - ny * length); g.stroke();
            if (shot.tier >= 2) {
                style(g, light, .75 + shot.tier * .05, Math.max(1.5, r * .28));
                line(g, x - nx * r * .15, y - ny * r * .15, x - nx * length * .76, y - ny * length * .76); g.stroke();
            }
        }
        g.fillColor = tone(shot.tier > 2 ? light : detail, .76);
        for (let j = 0; j < count; j++) {
            const u = (j / count + t * (kind === 'pot' ? 2.8 : 5) + (shot.id % 7) * .11) % 1;
            const lat = (j % 2 === 0 ? 1 : -1) * ((j % 3) + 1) * 2.4 * fly;
            const xx = x - nx * length * (.29 + u * .81) - ny * lat;
            const yy = y - ny * length * (.29 + u * .81) + nx * lat + (kind === 'pot' ? u * 11 : 0);
            fleck(g, kind, xx, yy, (3.1 + shot.tier * .52) * (.9 - .62 * u), a + t * 2);
        }
        g.fill();
    }
}
