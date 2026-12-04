import type { Graphics } from 'cc';
import type { ViewFrame } from '../core/Types';
import { color } from './UI';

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
const alpha = (hex: string, a: number) => color(hex + Math.max(0, Math.min(255, Math.round(a * 255))).toString(16).padStart(2, '0'));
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
    // Warm outer contour always means hostile, including the Lion's violet ghost sparks.
    circle(g,x,y,r+(heavy||ghost?5:3),2.5,'#ff8043',.92);
    if(drum||ghost) circle(g,x+nx*r*.24,y+ny*r*.24,r*.56,1.45,b,.70);
}

export function enemyPoseFx(g: Graphics,e: Enemy,time: number): void {
    if(e.action!=='aim'&&e.action!=='rush') return;
    const [main,hot]=inks(e.typeId);
    const aim=e.action==='aim', isBoss=e.typeId==='lionKing',r=e.radius;
    const p=aim?Math.max(0,Math.min(1,1-e.timer/(isBoss?.72:.55))):Math.max(0,Math.min(1,e.timer/.45));
    const nx=e.dirX,ny=e.dirY, t=time*13+e.id;
    if(aim) {
        const x=e.x+nx*r*.69,y=e.y+ny*r*.69;
        g.strokeColor=alpha(main,.48+p*.43);g.lineWidth=2.3;
        for(const sign of [-1,1]){
            const shift=r*(1.20-p*.61)*sign,dx=-ny*shift,dy=nx*shift;
            g.moveTo(x+dx-nx*r*.30,y+dy-ny*r*.30);g.lineTo(x+dx,y+dy);g.lineTo(x+dx-nx*r*.30-ny*sign*5,y+dy-ny*r*.30+nx*sign*5);
        } g.stroke();
        diamond(g,x+nx*(r*.38+Math.sin(t)*2),y+ny*(r*.38+Math.sin(t)*2),3+p*2,hot,.48+p*.43);
    } else {
        g.strokeColor=alpha(main,.21+p*.56);g.lineWidth=isBoss?4:2.4;
        for(const side of [-1,1]) for(let i=0;i<3;i++){
            const s=(.42+i*.21)*r*side, dist=r*(1+i*.33)*(isBoss?1.3:1);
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

export function bossGround(g: Graphics,e: Effect): void {
    const p=Math.max(0,Math.min(1,1-e.left/e.duration)), x=e.x,y=e.y,r=e.radius;
    const inner=Math.max(0,Math.min(r-1,e.toX));
    const [ink,hot]=inks(e.weaponId), hazard=e.kind==='hazard', fade=1-p;
    if(hazard){
        g.fillColor=alpha('#ff2e4d',.22+p*.36);
        if(!inner){g.circle(x,y,r);g.fill();}
        else {g.lineWidth=r-inner;g.strokeColor=alpha('#ff2e4d',.26+p*.36);g.circle(x,y,(r+inner)/2);g.stroke();}
        circle(g,x,y,r,5.2,'#14040a',.60);
        circle(g,x,y,r,3,'#ffd9a8',.88+p*.12);
        if(inner){circle(g,x,y,inner,4,'#14040a',.55);circle(g,x,y,inner,2.2,'#ffd9a8',.86+p*.14);}
        g.strokeColor=alpha('#fff3d4',.88);g.lineWidth=3.2;
        g.arc(x,y,r-4,-Math.PI/2,-Math.PI/2+TAU*Math.max(.01,p),false);g.stroke();
        if(!inner){
            diamond(g,x,y,7+5*p,'#fff5d6',.76+.22*p);
            circle(g,x,y,Math.max(7,r*(1-p)*.82),1.8,'#fff5d6',.56);
        }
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
