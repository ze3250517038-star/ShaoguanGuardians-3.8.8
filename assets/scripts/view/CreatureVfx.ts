import type { Graphics } from 'cc';
import type { ViewFrame } from '../core/Types';
import { colorAlpha } from './UI';

type Effect = ViewFrame['effects'][number];
type Shot = ViewFrame['shots'][number];
type Drop = ViewFrame['drops'][number];
type Enemy = ViewFrame['enemies'][number];
const TAU = Math.PI * 2;
const palette: Record<string, [string, string]> = {
    neon: ['#fb657f','#ffc2ba'], kite: ['#ffa159','#ffecaa'],
    lantern: ['#d279e9','#fff0b8'], sprout: ['#a4bf65','#e1f595'],
    drum: ['#ff7155','#ffd185'], stone: ['#db897b','#ffd0a4'],
    eliteLion: ['#ffc05b','#ffeea4'], eliteDrum: ['#d985eb','#ffe6c9'],
    lionKing: ['#ff8a74','#ffe0b8'], cliffLord: ['#ef8759','#ffdb9f'],
};
const inks = (id: string) => palette[id] ?? palette.neon;
const alpha = (hex: string, a: number) => colorAlpha(hex, a);
const line = (g: Graphics, x: number, y: number, xx: number, yy: number) => { g.moveTo(x,y); g.lineTo(xx,yy); };
function disc(g: Graphics,x: number,y: number,r: number,hex: string,a: number): void {
    g.fillColor=alpha(hex,a); g.circle(x,y,Math.max(.4,r)); g.fill();
}
function diamond(g: Graphics,x: number,y: number,r: number,hex: string,a: number): void {
    g.fillColor=alpha(hex,a);
    g.moveTo(x,y+r); g.lineTo(x+r*.63,y); g.lineTo(x,y-r); g.lineTo(x-r*.63,y); g.close(); g.fill();
}
function circle(g: Graphics,x: number,y: number,r: number,w: number,hex: string,a: number): void {
    g.strokeColor=alpha(hex,a); g.lineWidth=w; g.circle(x,y,Math.max(1,r)); g.stroke();
}
function polygon(g: Graphics,x: number,y: number,r: number,sides: number,rot: number): void {
    for(let i=0;i<sides;i++){
        const a=rot+TAU*i/sides;
        const px=x+Math.cos(a)*r, py=y+Math.sin(a)*r;
        if(i===0) g.moveTo(px,py); else g.lineTo(px,py);
    }
    g.close();
}

export function spiritTrace(g: Graphics, drop: Drop, y: number, time: number, px: number, py: number): void {
    if (drop.kind !== 'bean' && drop.kind !== 'gold') return;
    const x=drop.x, r=drop.radius, gold=drop.kind==='gold', c=gold?'#ffca62':'#58fabb', hot=gold?'#fff5be':'#d7fff4';
    const t=time*4+drop.id*1.71, pulse=.5+Math.sin(t)*.5, range=Math.hypot(px-x,py-drop.y);
    disc(g,x,y,r*(1.85+pulse*.32),c,.12+pulse*.08);
    circle(g,x,y,r*(1.26+pulse*.20),1.2,c,.42+pulse*.26);
    for(let i=0;i<3;i++){
        const a=t-2.09*i;
        diamond(g,x+Math.cos(a)*r*1.38,y+Math.sin(a)*r*.96,1.5+(1+i)*.38,i===0?hot:c,.40+pulse*.43);
    }
    if(range<132&&range>10){
        const nx=(px-x)/range,ny=(py-drop.y)/range;
        g.strokeColor=alpha(c,.46);g.lineWidth=2;
        g.moveTo(x-nx*r*3.9+ny*4,y-ny*r*3.9-nx*4);
        g.quadraticCurveTo(x-nx*r*1.4-ny*5,y-ny*r*1.4+nx*5,x,y);g.stroke();
    }
}

export function hostileTrace(g: Graphics,s: Shot,x: number,y: number,r: number,time: number): void {
    const id=s.weaponId||'neon', [a,b]=inks(id);
    const sp=Math.max(1,Math.hypot(s.vx,s.vy)),nx=s.vx/sp,ny=s.vy/sp;
    const heavy=id==='cliffLord', ghost=id==='lionKing', drum=id==='eliteDrum';
    const size=heavy?4.6:3.5;
    g.strokeColor=alpha(a,.42);g.lineWidth=heavy?8:5;
    g.moveTo(x-nx*r*3.4,y-ny*r*3.4);
    g.quadraticCurveTo(x-nx*r*1.5+ny*5,y-ny*r*1.5-nx*5,x,y);g.stroke();
    for(let i=1;i<=3;i++){
        const wobble=Math.sin(time*15+s.id+i)*r*.72;
        diamond(g,x-nx*r*(1+i*.7)-ny*wobble,y-ny*r*(1+i*.7)+nx*wobble,size-i*.62,i===1?b:a,.80-i*.16);
    }
    // Warm outer contour always means hostile, backed by a dark rim so bullets read over bright VFX.
    circle(g,x,y,r+(heavy||ghost?5.5:3.5),4.2,'#090308',.68);
    circle(g,x,y,r+(heavy||ghost?5:3),2.5,'#ff8043',.95);
    if(drum||ghost) circle(g,x+nx*r*.24,y+ny*r*.24,r*.56,1.55,b,.78);
}

/** High-contrast top-pass bullet core/rim drawn above friendly weapon VFX & Ult bursts. */
export function hostileOverlay(g: Graphics,s: Shot,x: number,y: number,r: number,time: number): void {
    const id=s.weaponId||'neon', [a,b]=inks(id);
    const heavy=id==='cliffLord', ghost=id==='lionKing';
    const rimR=r+(heavy||ghost?4.2:2.8);
    const pulse=.5+.5*Math.sin(time*18+s.id);
    circle(g,x,y,rimR,4.0,'#09030a',.78);
    circle(g,x,y,rimR,2.2,ghost?'#ff6e54':'#ff8043',.96);
    disc(g,x,y,Math.max(2.6,r*.48),b,.82+.16*pulse);
    disc(g,x,y,Math.max(1.5,r*.24),'#ffffff',.92);
    if(heavy||ghost) circle(g,x,y,r*.68,1.3,a,.75);
}

export function enemyPoseFx(g: Graphics,e: Enemy,time: number): void {
    if(e.action!=='aim'&&e.action!=='rush') return;
    const [main,hot]=inks(e.typeId);
    const aim=e.action==='aim', isBoss=e.typeId==='lionKing',r=e.radius;
    const p=aim?Math.max(0,Math.min(1,1-e.timer/(isBoss?.72:.55))):Math.max(0,Math.min(1,e.timer/.45));
    const nx=e.dirX,ny=e.dirY, t=time*13+e.id;
    if(aim) {
        const x=e.x+nx*r*.69,y=e.y+ny*r*.69;
        g.strokeColor=alpha(p>.72?'#fff3d4':main,.54+p*.44);g.lineWidth=isBoss?3:2.4;
        for(const sign of [-1,1]){
            const shift=r*(1.20-p*.61)*sign,dx=-ny*shift,dy=nx*shift;
            g.moveTo(x+dx-nx*r*.30,y+dy-ny*r*.30);g.lineTo(x+dx,y+dy);g.lineTo(x+dx-nx*r*.30-ny*sign*5,y+dy-ny*r*.30+nx*sign*5);
        } g.stroke();
        diamond(g,x+nx*(r*.38+Math.sin(t)*2),y+ny*(r*.38+Math.sin(t)*2),3.2+p*2.6,p>.72?'#fff5d6':hot,.56+p*.42);
    } else {
        g.strokeColor=alpha(main,.26+p*.58);g.lineWidth=isBoss?4.4:2.5;
        for(const side of [-1,1]) for(let i=0;i<3;i++){
            const s=(.42+i*.21)*r*side, dist=r*(1+i*.33)*(isBoss?1.35:1);
            const x=e.x-ny*s-nx*r*.2,y=e.y+nx*s-ny*r*.2;
            line(g,x,y,x-nx*dist,y-ny*dist);
        } g.stroke();
    }
}

export function drawCreatureEvent(g: Graphics,e: Effect): void {
    const p=Math.max(0,Math.min(1,1-e.left/e.duration)), decay=1-p, x=e.x,y=e.y,r=e.radius;
    const pickup=e.weaponId.startsWith('pickup:');
    const id=e.weaponId.split(':')[1]||e.weaponId;
    const [a,b]=pickup?(id==='gold'?['#ffcc68','#fff8c3']:['#4ef5b6','#dcfff0']):inks(id);
    const heading=Math.atan2(e.toY-y,e.toX-x);
    const count=pickup?6:id==='drum'||id==='eliteDrum'?8:5;
    if(pickup) {
        circle(g,x,y,r*(.19+.78*p),2,a,decay*.80);
        g.strokeColor=alpha(b,decay*.64);g.lineWidth=2;
        g.moveTo(x,y);g.quadraticCurveTo((e.toX+x)*.5+4,(e.toY+y)*.5+7,e.toX,e.toY+9*p);g.stroke();
    } else {
        g.strokeColor=alpha(a,decay*.63);g.lineWidth=6*decay+1;
        const full=id==='drum'||id==='eliteDrum'||id==='sprout';
        if(full)g.circle(x,y,Math.max(1,r*(.42+.58*p)));
        else g.arc(x,y,Math.max(2,r*(.53+.47*p)),heading-1.03,heading+1.03,false);
        g.stroke();
    }
    for(let i=0;i<count;i++){
        const s=i/count, ang=pickup?TAU*s+heading+p*2.8:heading+(s-.43)*3.7;
        const rad=r*(.30+p*(.91+(i%3)*.11));
        const px=x+rad*Math.cos(ang),py=y+rad*Math.sin(ang)+(pickup?13*p:0);
        if (id==='stone'||id==='kite'||pickup) diamond(g,px,py,1.6+4*decay,i%2?b:a,decay*.90);
        else disc(g,px,py,1.2+3.6*decay,i%2?b:a,decay*.80);
    }
}

export function bossGround(g: Graphics,e: Effect,overlay?: Graphics): void {
    const p=Math.max(0,Math.min(1,1-e.left/e.duration)), x=e.x,y=e.y,r=e.radius;
    const inner=Math.max(0,Math.min(r-1,e.toX));
    const [ink,hot]=inks(e.weaponId), hazard=e.kind==='hazard', fade=1-p;
    const top=overlay??g;
    if(hazard){
        const rock=e.weaponId==='cliffLord'&&!inner;
        const beat=p>.78;
        const rimInk=beat?'#fff5d6':'#ffd9a8';
        // Pass 1 (ground layer beneath actors): fill only inside the true hitbox region.
        g.fillColor=alpha('#ff2e4d',.22+p*.34);
        if(rock){
            polygon(g,x,y,r,8,Math.PI/8); g.fill();
        } else if(!inner){
            g.circle(x,y,r); g.fill();
        } else {
            g.lineWidth=r-inner; g.strokeColor=alpha('#ff2e4d',.26+p*.34);
            g.circle(x,y,(r+inner)/2); g.stroke();
        }

        // Pass 2 (top dangerOverlay above friendly VFX & Ults): crisp dark-backed outlines & countdowns.
        if(rock){
            // Octagonal rockfall perimeter + 4 corner reticle brackets + crosshair + shrinking impact ring.
            top.strokeColor=alpha('#14040a',.76); top.lineWidth=5.4;
            polygon(top,x,y,r,8,Math.PI/8); top.stroke();
            top.strokeColor=alpha(rimInk,.92+p*.08); top.lineWidth=beat?3.4:2.8;
            polygon(top,x,y,r,8,Math.PI/8); top.stroke();

            top.strokeColor=alpha('#14040a',.70); top.lineWidth=4.2;
            for(let i=0;i<4;i++){
                const a=Math.PI/4+i*Math.PI/2;
                line(top,x+Math.cos(a)*r*.74,y+Math.sin(a)*r*.74,x+Math.cos(a)*r*1.08,y+Math.sin(a)*r*1.08);
            }
            top.stroke();
            top.strokeColor=alpha('#ffdb9f',.86); top.lineWidth=2.1;
            for(let i=0;i<4;i++){
                const a=Math.PI/4+i*Math.PI/2;
                line(top,x+Math.cos(a)*r*.74,y+Math.sin(a)*r*.74,x+Math.cos(a)*r*1.08,y+Math.sin(a)*r*1.08);
            }
            line(top,x-r*.42,y,x+r*.42,y); line(top,x,y-r*.42,x,y+r*.42);
            top.stroke();

            const dropOff=(1-p)*44;
            disc(top,x+dropOff*.14,y+dropOff,5+5*p,'#14040a',.52);
            diamond(top,x,y,6.5+4.5*p,'#fff5d6',.82+.18*p);
            circle(top,x,y,Math.max(6,r*(1-p)*.84),2.0,'#fff5d6',.72);
            top.strokeColor=alpha('#fff3d4',.92); top.lineWidth=3.2;
            top.arc(x,y,r-5,-Math.PI/2,-Math.PI/2+TAU*Math.max(.01,p),false); top.stroke();
            return;
        }

        circle(top,x,y,r,5.4,'#14040a',.76);
        circle(top,x,y,r,beat?3.4:2.8,rimInk,.92+p*.08);
        if(inner){
            // Quake annulus: dashed safe-zone border at `inner` so the empty safe core is unmistakable.
            const segs=16, step=TAU/segs;
            top.strokeColor=alpha('#071018',.78); top.lineWidth=4.6;
            for(let i=0;i<segs;i++){
                const sa=i*step;
                top.moveTo(x+Math.cos(sa)*inner,y+Math.sin(sa)*inner);
                top.arc(x,y,inner,sa,sa+step*.56,false);
            }
            top.stroke();
            top.strokeColor=alpha(beat?'#fff5d6':'#64efd4',.90); top.lineWidth=2.4;
            for(let i=0;i<segs;i++){
                const sa=i*step;
                top.moveTo(x+Math.cos(sa)*inner,y+Math.sin(sa)*inner);
                top.arc(x,y,inner,sa,sa+step*.56,false);
            }
            top.stroke();

            const tickAlpha=p>.62?.48+(p-.62)*1.35:.30+p*.25;
            top.strokeColor=alpha('#fff3d4',tickAlpha); top.lineWidth=p>.62?2.2:1.5;
            for(let i=0;i<10;i++){
                const a=TAU*i/10+e.id*.3;
                line(top,x+Math.cos(a)*(inner+5),y+Math.sin(a)*(inner+5),x+Math.cos(a)*(r-5),y+Math.sin(a)*(r-5));
            }
            top.stroke();
        } else {
            // Lion King hooked scythe reap: circular boundary + curved crescent blade hints.
            const rot=(e.id%3-1)*.34;
            const a0=rot+.55, a1=rot+.80;
            top.strokeColor=alpha('#14040a',.65); top.lineWidth=4.8;
            top.moveTo(x+4+Math.cos(a0)*r*.60,y-4+Math.sin(a0)*r*.60);
            top.arc(x+4,y-4,r*.60,a0,rot+3.25,false); top.stroke();
            top.strokeColor=alpha('#ffe0b8',.64+p*.32); top.lineWidth=2.6;
            top.moveTo(x+4+Math.cos(a0)*r*.60,y-4+Math.sin(a0)*r*.60);
            top.arc(x+4,y-4,r*.60,a0,rot+3.25,false);
            top.moveTo(x+2+Math.cos(a1)*r*.42,y-2+Math.sin(a1)*r*.42);
            top.arc(x+2,y-2,r*.42,a1,rot+2.90,false);
            top.stroke();
            diamond(top,x,y,7+5*p,'#fff5d6',.82+.18*p);
            circle(top,x,y,Math.max(7,r*(1-p)*.82),2.0,'#fff5d6',.68);
        }
        top.strokeColor=alpha('#fff3d4',.92); top.lineWidth=3.4;
        top.arc(x,y,r-4,-Math.PI/2,-Math.PI/2+TAU*Math.max(.01,p),false); top.stroke();
        return;
    }
    if(e.kind==='ring'){
        circle(g,x,y,r*(.42+p*.58),2.2,ink,.75);
        for(let i=0;i<12;i++){
            const a=TAU*i/12;
            diamond(g,x+Math.cos(a)*r*(.42+p*.55),y+Math.sin(a)*r*(.42+p*.55),3+p*2,hot,.48+p*.37);
        }
        return;
    }
    const ghost=e.weaponId==='lionKing';
    if(!inner)disc(g,x,y,r*(.68+p*.32),ink,fade*.29);
    if(ghost){
        // The sickle's three locked landing points read as hooked blades rather than generic explosions.
        const rot=(e.id%3-1)*.34, reach=r*(.46+.45*p);
        for(let j=0;j<3;j++){
            g.strokeColor=alpha(j===1?hot:ink,fade*(j===1?.92:.48));g.lineWidth=j===1?3.6:8;
            g.arc(x+8,y-8,reach+j*5,rot+.45,rot+3.36,false);g.stroke();
        }
    } else if(!inner&&r<78) {
        // Terracotta rock fragments with a falling streak at the instant of contact.
        const t=Math.min(1,p*4),lift=(1-t)*92;
        g.strokeColor=alpha(hot,fade*(1-t)*.77);g.lineWidth=5;
        line(g,x+lift*.26,y+lift+25,x,y+lift*.30);g.stroke();
        diamond(g,x+lift*.11,y+lift*.52,12+4*fade,ink,fade*.91);
    }
    circle(g,x,y,r*(.85+.15*p),2+6*fade,ink,fade*.86);
    if(inner)circle(g,x,y,inner+Math.min(6,p*7),2+4*fade,hot,fade*.71);
    for(let i=0;i<(inner?14:10);i++){
        const a=TAU*i/(inner?14:10)+e.id*.77+(ghost?p*.7:0), rp=(inner?inner:r*.2)+(r-inner)*.72*p+(i%3)*3;
        const px=x+Math.cos(a)*rp,py=y+Math.sin(a)*rp+(ghost?14:36)*Math.sin(Math.PI*p)*(i%3)*.5;
        diamond(g,px,py,2+7*fade,i%3===0?hot:ink,.90*fade);
        if(i%2===0){
            g.strokeColor=alpha(i%4?ink:hot,fade*.55);g.lineWidth=ghost?2:3;
            if(ghost){g.arc(x,y,r*(.56+.36*p),a,a+(.38+.28*fade),false);}
            else {g.moveTo(px,py);g.lineTo(px-Math.cos(a)*r*.16,py-Math.sin(a)*r*.16);g.lineTo(px-Math.cos(a+.22)*r*.33,py-Math.sin(a+.22)*r*.33);}
            g.stroke();
        }
    }
}

/** Batch 2: Role Ult extensions ('ult:trail', 'ult:echo', 'ult:counter') and 4-piece Bond procs ('bond:campus', 'bond:mountain'). */
export function drawSpecialEffect(marks: Graphics,fx: Graphics,e: Effect): boolean {
    const id=e.weaponId;
    if(!id.startsWith('ult:')&&!id.startsWith('bond:')) return false;
    const p=Math.max(0,Math.min(1,1-e.left/Math.max(.01,e.duration)));
    const fade=1-p, x=e.x, y=e.y, r=e.radius;

    if(id==='ult:trail'){
        // Frosty-cyan coffee wake on ground `marks`, never obscuring top `dangerOverlay`.
        const a=Math.min(1,(e.left/Math.max(.01,e.duration))*3.2);
        marks.fillColor=alpha('#64efd4',.13*a);
        marks.circle(x,y,r); marks.fill();
        marks.strokeColor=alpha('#8be9f5',.48*a); marks.lineWidth=1.8;
        marks.circle(x,y,r); marks.stroke();
        const spin=p*3.6+e.id;
        marks.strokeColor=alpha('#d8ffff',.55*a); marks.lineWidth=1.6;
        marks.moveTo(x+Math.cos(spin)*r*.68,y+Math.sin(spin)*r*.68);
        marks.arc(x,y,r*.68,spin,spin+Math.PI*1.15,false);
        marks.stroke();
        diamond(marks,x+Math.cos(-spin)*r*.32,y+Math.sin(-spin)*r*.32,3.2*a,'#d8ffff',.60*a);
        return true;
    }

    if(id==='ult:echo'){
        // Opera delayed 2nd bullet-clearing wave: double pink-gold harmonic rings + ribbon ticks.
        const rad=r*(.22+.78*(1-(1-p)*(1-p)));
        circle(fx,x,y,rad,4.8*fade+1,'#ff8fca',fade*.88);
        circle(fx,x,y,rad*.80,2.8*fade+1,'#ffd166',fade*.85);
        fx.strokeColor=alpha('#ffe4f4',fade*.72); fx.lineWidth=2.0;
        for(let i=0;i<12;i++){
            const a=TAU*i/12+p*1.1;
            line(fx,x+Math.cos(a)*rad*.84,y+Math.sin(a)*rad*.84,x+Math.cos(a)*rad*1.04,y+Math.sin(a)*rad*1.04);
        }
        fx.stroke();
        return true;
    }

    if(id==='ult:counter'){
        // Martial heir golden hammer-counter shockwave.
        const rad=r*(.28+.72*(1-(1-p)*(1-p)));
        circle(fx,x,y,rad,5.5*fade+1.2,'#ffd166',fade*.92);
        circle(fx,x,y,rad*.68,2.6*fade+.8,'#fff5d6',fade*.85);
        for(let i=0;i<8;i++){
            const a=TAU*i/8+e.id*.4;
            diamond(fx,x+Math.cos(a)*rad*.92,y+Math.sin(a)*rad*.92,3.5+4.5*fade,i%2?'#ffd166':'#fff5d6',fade*.90);
        }
        return true;
    }

    if(id==='bond:campus'){
        // Campus 4-piece continuous-move electric-cyan lightning streak.
        const dx=e.toX-x, dy=e.toY-y, len=Math.hypot(dx,dy);
        if(len>=1){
            const nx=dx/len, ny=dy/len, segs=6;
            fx.strokeColor=alpha('#64efd4',fade*.52); fx.lineWidth=7.5*fade+1.5;
            fx.moveTo(x,y);
            for(let i=1;i<segs;i++){
                const t=i/segs, jitter=Math.sin(i*3.7+e.id)*11*(1-p*.5);
                fx.lineTo(x+dx*t-ny*jitter,y+dy*t+nx*jitter);
            }
            fx.lineTo(e.toX,e.toY); fx.stroke();

            fx.strokeColor=alpha('#e8ffff',fade*.96); fx.lineWidth=2.6*fade+1;
            fx.moveTo(x,y);
            for(let i=1;i<segs;i++){
                const t=i/segs, jitter=Math.sin(i*3.7+e.id)*11*(1-p*.5);
                fx.lineTo(x+dx*t-ny*jitter,y+dy*t+nx*jitter);
            }
            fx.lineTo(e.toX,e.toY); fx.stroke();
        }
        diamond(fx,e.toX,e.toY,6+7*fade,'#e8ffff',fade*.92);
        circle(fx,e.toX,e.toY,14+18*p,2.2,'#64efd4',fade*.82);
        return true;
    }

    if(id==='bond:mountain'){
        // Mountain 4-piece wall-shatter terracotta-gold rock burst.
        const rad=r*(.26+.74*(1-(1-p)*(1-p)));
        disc(fx,x,y,rad*.72,'#ff9854',fade*.22);
        circle(fx,x,y,rad,4.2*fade+1,'#ff9854',fade*.90);
        circle(fx,x,y,rad*.74,2.2*fade+.6,'#ffd166',fade*.82);
        fx.strokeColor=alpha('#ffd166',fade*.72); fx.lineWidth=2.4;
        for(let i=0;i<8;i++){
            const a=TAU*i/8+e.id*.61;
            const rp=rad*(.32+.66*p);
            const px=x+Math.cos(a)*rp, py=y+Math.sin(a)*rp;
            line(fx,x+Math.cos(a)*rad*.18,y+Math.sin(a)*rad*.18,px,py);
            diamond(fx,px,py,3.2+5.8*fade,i%2?'#ffd166':'#ff9854',fade*.92);
        }
        fx.stroke();
        return true;
    }

    return false;
}
