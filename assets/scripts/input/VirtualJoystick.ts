import { _decorator, Component, EventKeyboard, EventTouch, game, Game, Graphics, input, Input, KeyCode, Node, UITransform, Vec3, view } from 'cc';
import type { InputCommand, XY } from '../core/Types';
import { color } from '../view/UI';
const { ccclass } = _decorator;
@ccclass('VirtualJoystick')
export class VirtualJoystick extends Component {
    playerId = '';
    onCommand: (c: InputCommand) => void = () => { };
    onSkill: () => void = () => { };
    private finger: number | null = null;
    private origin: XY = { x: 0, y: 0 };
    private keys = new Set<KeyCode>();
    private ink!: Graphics;
    private readonly radius = 74;
    onLoad(): void { this.ink = this.getComponent(Graphics) ?? this.node.addComponent(Graphics); }
    fitVisibleArea(): void {
        const { width, height } = view.getVisibleSize();
        this.getComponent(UITransform)!.setContentSize(width, height / 2);
        this.node.setPosition(0, -height / 4, 0);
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
        return this.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(ui.x, ui.y, 0));
    }
    private down(e: EventTouch): void {
        if (this.finger !== null)
            return;
        this.finger = e.getID() ?? 0;
        this.origin = this.point(e);
        this.move(e);
    }
    private move(e: EventTouch): void {
        if ((e.getID() ?? 0) !== this.finger)
            return;
        const p = this.point(e), dx = p.x - this.origin.x, dy = p.y - this.origin.y;
        const distance = Math.hypot(dx, dy);
        const dead = 7;
        const scale = distance > dead ? Math.min(1, (distance - dead) / (this.radius - dead)) / distance : 0;
        const x = dx * scale, y = dy * scale;
        this.emit(x, y);
        const g = this.ink;
        g.clear();
        g.fillColor = color('#0c1a2758');
        g.circle(this.origin.x, this.origin.y, this.radius);
        g.fill();
        g.lineWidth = 3;
        g.strokeColor = color('#7ee8d2aa');
        g.circle(this.origin.x, this.origin.y, this.radius);
        g.stroke();
        g.lineWidth = 2;
        g.strokeColor = color('#7ee8d255');
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            g.moveTo(this.origin.x + dx * (this.radius - 10), this.origin.y + dy * (this.radius - 10));
            g.lineTo(this.origin.x + dx * (this.radius - 2), this.origin.y + dy * (this.radius - 2));
        }
        g.stroke();
        const tx = this.origin.x + x * this.radius, ty = this.origin.y + y * this.radius;
        g.fillColor = color('#5ee8c855');
        g.circle(tx, ty, 26);
        g.fill();
        g.fillColor = color('#e8fff9e6');
        g.circle(tx, ty, 17);
        g.fill();
    }
    private up(e: EventTouch): void {
        if ((e.getID() ?? 0) !== this.finger)
            return;
        this.finger = null;
        this.ink.clear();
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
