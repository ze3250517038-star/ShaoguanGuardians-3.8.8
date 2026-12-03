import { Button, Color, Graphics, Label, Layers, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import type { StatKey, Tier } from '../core/Types';

export const palette = {
    background: '#0b1520',
    surface: '#122332',
    card: '#182f40',
    cardHi: '#1f3e52',
    border: '#325a70',
    ink: '#f0f7f5',
    muted: '#9cb7c1',
    mint: '#5ee8c8',
    mintInk: '#0a262a',
    gold: '#ffd166',
    red: '#ff6b8b',
    purple: '#c894ff',
    blue: '#64c8ff',
    coral: '#ff8e6b',
};

export const tierColors: Record<Tier, { fill: string; stroke: string; text: string }> = {
    1: { fill: '#1a2f3f', stroke: '#7292a6', text: '#e8f3f7' },
    2: { fill: '#15344e', stroke: '#4ea8ea', text: '#8cd5ff' },
    3: { fill: '#2a2248', stroke: '#a974f5', text: '#dab7ff' },
    4: { fill: '#431d31', stroke: '#ff5f82', text: '#ff90aa' },
};

const colors = new Map<string, Color>();
export function color(hex: string): Color {
    let value = colors.get(hex);
    if (!value) {
        value = new Color();
        Color.fromHEX(value, hex);
        colors.set(hex, value);
    }
    return value;
}

export function layer(parent: Node, name: string, w = 0, h = 0, x = 0, y = 0): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    n.addComponent(UITransform).setContentSize(w, h);
    n.setParent(parent);
    n.setPosition(x, y, 0);
    return n;
}

export function setOutline(label: Label, width = 2, hex = '#071018'): Label {
    label.enableOutline = true;
    label.outlineColor = color(hex);
    label.outlineWidth = width;
    return label;
}

export function textAt(
    parent: Node,
    str: string,
    x: number,
    y: number,
    size: number,
    ink = palette.ink,
    width = 640,
    height = size * 1.55,
    outline = false,
): Label {
    const n = layer(parent, 'Text', width, height, x, y), l = n.addComponent(Label);
    l.string = str;
    l.fontSize = size;
    l.lineHeight = Math.ceil(size * 1.22);
    l.color = color(ink);
    l.horizontalAlign = Label.HorizontalAlign.CENTER;
    l.verticalAlign = Label.VerticalAlign.CENTER;
    l.overflow = Label.Overflow.SHRINK;
    l.enableWrapText = false;
    if (outline) setOutline(l, Math.max(2, Math.round(size * 0.08)));
    return l;
}

export function fitSprite(
    sprite: Sprite,
    frame: SpriteFrame | undefined,
    boxW: number,
    boxH: number,
    mode: 'contain' | 'cover' = 'contain',
): void {
    sprite.spriteFrame = frame ?? null;
    sprite.node.active = !!frame;
    if (!frame) return;
    const { width, height } = frame.originalSize;
    const w = Math.max(width, 1), h = Math.max(height, 1);
    const scale = mode === 'cover' ? Math.max(boxW / w, boxH / h) : Math.min(boxW / w, boxH / h);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.getComponent(UITransform)!.setContentSize(w * scale, h * scale);
}

export function spriteIcon(
    parent: Node,
    name: string,
    frame: SpriteFrame | undefined,
    x: number,
    y: number,
    boxW: number,
    boxH: number,
    mode: 'contain' | 'cover' = 'contain',
): Sprite {
    const n = layer(parent, name, boxW, boxH, x, y);
    const sprite = n.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    fitSprite(sprite, frame, boxW, boxH, mode);
    return sprite;
}

export function plate(
    parent: Node,
    name: string,
    x: number,
    y: number,
    w: number,
    h: number,
    fill: string,
    stroke?: string,
    radius?: number,
): Node {
    const n = layer(parent, name, w, h, x, y), g = n.addComponent(Graphics);
    const r = radius ?? Math.min(16, h / 4);
    g.fillColor = color('#050a1066');
    g.roundRect(-w / 2, -h / 2 - 4, w, h, r);
    g.fill();
    g.fillColor = color(fill);
    g.roundRect(-w / 2, -h / 2, w, h, r);
    g.fill();
    if (w > 24 && h > 16) {
        g.strokeColor = color('#ffffff1a');
        g.lineWidth = 1.5;
        g.moveTo(-w / 2 + r * 0.65, h / 2 - 2);
        g.lineTo(w / 2 - r * 0.65, h / 2 - 2);
        g.stroke();
    }
    g.strokeColor = color(stroke ?? palette.border);
    g.lineWidth = 2;
    g.roundRect(-w / 2, -h / 2, w, h, r);
    g.stroke();
    return n;
}

export function button(
    parent: Node,
    str: string,
    x: number,
    y: number,
    w: number,
    h: number,
    act: () => void,
    fill = '#214052',
    ink = palette.ink,
    size = 22,
    stroke?: string,
): Node {
    const widget = control(parent, x, y, w, h, act, size);
    widget.set(str, true, fill, ink, stroke);
    return widget.node;
}

export interface Control {
    node: Node;
    set(title: string, interactable?: boolean, fill?: string, ink?: string, stroke?: string): void;
}

// 高频按钮只改变 Label、Button.interactable 和背景颜色。
export function control(parent: Node, x: number, y: number, w: number, h: number, act: () => void, size = 22): Control {
    const n = layer(parent, 'Button', w, h, x, y);
    const g = n.addComponent(Graphics);
    const label = textAt(n, '', 0, 0, size, palette.ink, w - 16, h - 6);
    const click = n.addComponent(Button);
    click.target = n;
    click.transition = Button.Transition.SCALE;
    click.zoomScale = 0.95;
    click.duration = 0.08;
    n.on(Button.EventType.CLICK, act);
    let surface = '';
    const r = Math.min(15, h / 4);
    const update = (title: string, interactable = true, fill = '#214052', ink = palette.ink, stroke?: string): void => {
        const nextFill = interactable ? fill : '#252e3a';
        const nextStroke = stroke ?? (interactable ? '#ffffff26' : '#3a4652');
        const key = nextFill + '|' + nextStroke + '|' + (interactable ? '1' : '0');
        if (key !== surface) {
            surface = key;
            g.clear();
            g.fillColor = color('#050a1066');
            g.roundRect(-w / 2, -h / 2 - 3, w, h, r);
            g.fill();
            g.fillColor = color(nextFill);
            g.roundRect(-w / 2, -h / 2, w, h, r);
            g.fill();
            if (interactable && w > 24 && h > 16) {
                g.strokeColor = color('#ffffff20');
                g.lineWidth = 1.5;
                g.moveTo(-w / 2 + r * 0.65, h / 2 - 2);
                g.lineTo(w / 2 - r * 0.65, h / 2 - 2);
                g.stroke();
            }
            g.strokeColor = color(nextStroke);
            g.lineWidth = 2;
            g.roundRect(-w / 2, -h / 2, w, h, r);
            g.stroke();
        }
        label.string = title;
        label.color = color(interactable ? ink : '#7f919c');
        click.interactable = interactable;
    };
    return { node: n, set: update };
}

export interface PanelStage {
    root: Node;
    fit(width: number, height: number, safeTop: number): void;
    setBackdrop(frame?: SpriteFrame): void;
}

// 主体在常用竖屏高度以内居中，窄高比时整体缩放，填满背景的层独立适配。
export function panelStage(parent: Node, dim = false, bgFrame?: SpriteFrame): PanelStage {
    const bgSprite = layer(parent, 'Backdrop image').addComponent(Sprite);
    bgSprite.sizeMode = Sprite.SizeMode.CUSTOM;
    const backdrop = layer(parent, 'Panel background').addComponent(Graphics);
    const root = layer(parent, 'Panel content');
    let curFrame = bgFrame;
    let lastW = 720, lastH = 1280;
    const drawOverlay = (): void => {
        backdrop.clear();
        const hex = curFrame ? '#08121cd2' : (dim ? '#101721dc' : palette.background);
        backdrop.fillColor = color(hex);
        backdrop.rect(-lastW / 2, -lastH / 2, lastW, lastH);
        backdrop.fill();
    };
    const fit = (width: number, height: number, safeTop: number): void => {
        lastW = width;
        lastH = height;
        fitSprite(bgSprite, curFrame, width, height, 'cover');
        drawOverlay();
        const scale = Math.min(1, width / 720, Math.max(1, height - safeTop - 26) / 1100);
        root.setScale(scale, scale, 1);
        root.setPosition(0, -safeTop / 2 + 10);
    };
    const setBackdrop = (frame?: SpriteFrame): void => {
        curFrame = frame;
        fitSprite(bgSprite, curFrame, lastW, lastH, 'cover');
        drawOverlay();
    };
    return { root, fit, setBackdrop };
}

export function panelTitle(parent: Node, title: string, sub: string): Label {
    textAt(parent, title, 0, 506, 44, palette.ink, 640, 66, true);
    const accent = layer(parent, 'Title accent', 320, 12, 0, 474).addComponent(Graphics);
    accent.strokeColor = color('#5ee8c888');
    accent.lineWidth = 2;
    accent.moveTo(-150, 0);
    accent.lineTo(-12, 0);
    accent.moveTo(12, 0);
    accent.lineTo(150, 0);
    accent.stroke();
    accent.fillColor = color(palette.gold);
    accent.moveTo(0, 5);
    accent.lineTo(7, 0);
    accent.lineTo(0, -5);
    accent.lineTo(-7, 0);
    accent.close();
    accent.fill();
    return textAt(parent, sub, 0, 446, 20, palette.muted);
}

export function statText(key: StatKey, value: number, bonus: boolean): string {
    const percent = key === 'damage' || key === 'attackSpeed' || key === 'critRate';
    const n = Number((percent ? value * 100 : value).toFixed(percent ? 1 : 2));
    return (bonus ? '+' : '') + n + (percent ? '%' : '');
}
