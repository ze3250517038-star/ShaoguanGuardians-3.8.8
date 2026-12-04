import { _decorator, Component, EventKeyboard, EventTouch, game, Game, Graphics, input, Input, KeyCode, Node, UITransform, Vec3, view } from 'cc';
import type { InputCommand, XY } from '../core/Types';
import { color, colorAlpha } from '../view/UI';
const { ccclass } = _decorator;
const CARDINAL_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

@ccclass('VirtualJoystick')
export class VirtualJoystick extends Component {
    playerId = '';
    onCommand: (c: InputCommand) => void = () => { };
    onSkill: () => void = () => { };
    private finger: number | null = null;
    private readonly origin: XY = { x: 0, y: 0 };
    private readonly scratchPt: XY = { x: 0, y: 0 };
    private readonly keys = new Set<KeyCode>();
    private ink!: Graphics;
    private uiTransform!: UITransform;
    private readonly touchVec = new Vec3();
    private readonly radius = 74;
    private visibleW = 720;
    private visibleH = 1280;

    onLoad(): void {
        this.ink = this.getComponent(Graphics) ?? this.node.addComponent(Graphics);
        this.uiTransform = this.getComponent(UITransform)!;
    }

    fitVisibleArea(): void {
        const { width, height } = view.getVisibleSize();
        this.visibleW = width;
        this.visibleH = height;
        (this.uiTransform ??= this.getComponent(UITransform)!).setContentSize(width, height / 2);
        this.node.setPosition(0, -height / 4, 0);
        if (this.finger === null && this.enabledInHierarchy) this.drawIdle();
    }

    onEnable(): void {
        this.fitVisibleArea();
        this.node.on(Node.EventType.TOUCH_START, this.down, this);
        this.node.on(Node.EventType.TOUCH_MOVE, this.move, this);
        this.node.on(Node.EventType.TOUCH_END, this.up, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.up, this);
        input.on(Input.EventType.KEY_DOWN, this.keyDown, this);
        input.on(Input.EventType.KEY_UP, this.keyUp, this);
        game.on(Game.EVENT_HIDE, this.stop, this);
        view.on('canvas-resize', this.fitVisibleArea, this);
        if (this.finger === null) this.drawIdle();
    }

    onDisable(): void {
        this.node.off(Node.EventType.TOUCH_START, this.down, this);
        this.node.off(Node.EventType.TOUCH_MOVE, this.move, this);
        this.node.off(Node.EventType.TOUCH_END, this.up, this);
        this.node.off(Node.EventType.TOUCH_CANCEL, this.up, this);
        input.off(Input.EventType.KEY_DOWN, this.keyDown, this);
        input.off(Input.EventType.KEY_UP, this.keyUp, this);
        game.off(Game.EVENT_HIDE, this.stop, this);
        view.off('canvas-resize', this.fitVisibleArea, this);
        this.stop();
    }

    private point(e: EventTouch): XY {
        const ui = e.getUILocation();
        this.touchVec.set(ui.x, ui.y, 0);
        const out = (this.uiTransform ??= this.getComponent(UITransform)!).convertToNodeSpaceAR(this.touchVec, this.touchVec);
        this.scratchPt.x = out.x;
        this.scratchPt.y = out.y;
        return this.scratchPt;
    }

    private drawIdle(): void {
        const g = this.ink;
        if (!g) return;
        const ax = -Math.min(220, this.visibleW * 0.27);
        const ay = -this.visibleH / 4 + Math.min(180, this.visibleH * 0.22);
        const r = 52;
        g.clear();
        g.fillColor = color('#08152038');
        g.circle(ax, ay, r);
        g.fill();
        g.lineWidth = 2;
        g.strokeColor = color('#7ee8d248');
        g.circle(ax, ay, r);
        g.stroke();
        g.lineWidth = 1.6;
        g.strokeColor = color('#7ee8d238');
        for (let i = 0; i < CARDINAL_DIRS.length; i++) {
            const dx = CARDINAL_DIRS[i][0], dy = CARDINAL_DIRS[i][1];
            g.moveTo(ax + dx * (r - 10), ay + dy * (r - 10));
            g.lineTo(ax + dx * (r - 2), ay + dy * (r - 2));
        }
        g.stroke();
        g.fillColor = color('#7ee8d23a');
        g.circle(ax, ay, 14);
        g.fill();
    }

    private down(e: EventTouch): void {
        if (this.finger !== null)
            return;
        this.finger = e.getID() ?? 0;
        const p = this.point(e);
        this.origin.x = p.x;
        this.origin.y = p.y;
        this.move(e);
    }

    private move(e: EventTouch): void {
        if ((e.getID() ?? 0) !== this.finger)
            return;
        const p = this.point(e), dx = p.x - this.origin.x, dy = p.y - this.origin.y;
        const distance = Math.hypot(dx, dy);
        const dead = 7;
        const mag = distance > dead ? Math.min(1, (distance - dead) / (this.radius - dead)) : 0;
        const invDist = distance > 1e-4 ? 1 / distance : 0;
        const nx = dx * invDist, ny = dy * invDist;
        const x = nx * mag, y = ny * mag;
        this.emit(x, y);

        const ox = this.origin.x, oy = this.origin.y;
        const maxSnap = mag >= 0.95;
        const g = this.ink;
        g.clear();

        g.fillColor = color('#07131e6e');
        g.circle(ox, oy, this.radius);
        g.fill();

        g.lineWidth = maxSnap ? 3.5 : 3;
        g.strokeColor = maxSnap ? color('#ffd166cc') : colorAlpha('#7ee8d2', 0.52 + mag * 0.34);
        g.circle(ox, oy, this.radius);
        g.stroke();

        g.lineWidth = 1.4;
        g.strokeColor = color('#7ee8d23a');
        g.circle(ox, oy, dead + 4);
        g.stroke();

        g.lineWidth = 2;
        g.strokeColor = color('#7ee8d255');
        for (let i = 0; i < CARDINAL_DIRS.length; i++) {
            const cx = CARDINAL_DIRS[i][0], cy = CARDINAL_DIRS[i][1];
            g.moveTo(ox + cx * (this.radius - 10), oy + cy * (this.radius - 10));
            g.lineTo(ox + cx * (this.radius - 2), oy + cy * (this.radius - 2));
        }
        g.stroke();

        const tx = ox + x * this.radius, ty = oy + y * this.radius;
        if (mag > 0.02) {
            g.lineWidth = 4;
            g.strokeColor = colorAlpha(maxSnap ? '#ffd166' : '#5ee8c8', 0.25 + mag * 0.32);
            g.moveTo(ox, oy);
            g.lineTo(tx, ty);
            g.stroke();

            // Crisp directional chevron on the outer rim for instant heading clarity.
            const tipR = this.radius + 11;
            const baseR = this.radius + 3;
            const wing = 6.5;
            const tipX = ox + nx * tipR, tipY = oy + ny * tipR;
            const bx = ox + nx * baseR, by = oy + ny * baseR;
            g.fillColor = colorAlpha(maxSnap ? '#ffd166' : '#8ef7df', 0.45 + mag * 0.5);
            g.moveTo(tipX, tipY);
            g.lineTo(bx - ny * wing, by + nx * wing);
            g.lineTo(bx + ny * wing, by - nx * wing);
            g.close();
            g.fill();
        }

        g.fillColor = colorAlpha(maxSnap ? '#ffd166' : '#5ee8c8', 0.30 + mag * 0.22);
        g.circle(tx, ty, 27);
        g.fill();
        g.fillColor = color('#e8fff9ee');
        g.circle(tx, ty, 17);
        g.fill();
        g.fillColor = color(maxSnap ? '#fff4cc' : '#ffffff');
        g.circle(tx - 4, ty + 4, 5);
        g.fill();
    }

    private up(e: EventTouch): void {
        if ((e.getID() ?? 0) !== this.finger)
            return;
        this.finger = null;
        this.drawIdle();
        this.keyboard();
    }
    private keyDown(e: EventKeyboard): void {
        const first = !this.keys.has(e.keyCode);
        this.keys.add(e.keyCode);
        if (first && (e.keyCode === KeyCode.SPACE || e.keyCode === KeyCode.KEY_J)) this.onSkill();
        if (this.finger === null) this.keyboard();
    }
    private keyUp(e: EventKeyboard): void { this.keys.delete(e.keyCode); if (this.finger === null)
        this.keyboard(); }
    private keyboard(): void {
        const k = this.keys;
        const x = Number(k.has(KeyCode.KEY_D) || k.has(KeyCode.ARROW_RIGHT)) - Number(k.has(KeyCode.KEY_A) || k.has(KeyCode.ARROW_LEFT));
        const y = Number(k.has(KeyCode.KEY_W) || k.has(KeyCode.ARROW_UP)) - Number(k.has(KeyCode.KEY_S) || k.has(KeyCode.ARROW_DOWN));
        this.emit(x, y);
    }
    private stop(): void { this.finger = null; this.keys.clear(); this.ink?.clear(); this.emit(0, 0); }
    private emit(moveX: number, moveY: number): void { if (this.playerId)
        this.onCommand({ playerId: this.playerId, moveX, moveY }); }
}
