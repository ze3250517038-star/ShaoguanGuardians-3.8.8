import { Button, Color, Graphics, Label, Layers, Node, Rect, Size, Sprite, SpriteFrame, UITransform, Vec2 } from 'cc';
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

export function colorAlpha(hex: string, alpha: number): Color {
    const clamped = alpha <= 0 ? 0 : alpha >= 1 ? 1 : alpha;
    const step = Math.round(clamped * 31);
    const byte = Math.round(step * 255 / 31);
    return color(hex.slice(0, 7) + byte.toString(16).padStart(2, '0'));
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
    bold = false,
): Label {
    const n = layer(parent, 'Text', width, height, x, y), l = n.addComponent(Label);
    l.string = str;
    l.fontSize = size;
    l.lineHeight = Math.ceil(size * 1.22);
    l.isBold = bold || outline;
    l.color = color(ink);
    l.horizontalAlign = Label.HorizontalAlign.CENTER;
    l.verticalAlign = Label.VerticalAlign.CENTER;
    l.overflow = Label.Overflow.SHRINK;
    l.enableWrapText = false;
    if (outline) setOutline(l, Math.max(2, Math.round(size * 0.085)));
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

/**
 * 从大图切出一条目标比例的 SpriteFrame，等价于 cover 裁切，但不需要运行时 Mask。
 * 这样卡片内的场地图不会顶出边界，也不会增加 stencil draw call。
 */
function croppedFrame(source: SpriteFrame | undefined, aspect: number): SpriteFrame | undefined {
    if (!source) return undefined;
    const { x: rx, y: ry, width: rw0, height: rh0 } = source.rect;
    const width = rw0 > 0 ? rw0 : source.originalSize.width;
    const height = rh0 > 0 ? rh0 : source.originalSize.height;
    if (width <= 0 || height <= 0) return source;
    let w = width, h = height;
    if (w / h > aspect) w = h * aspect;
    else h = w / aspect;
    const copy = new SpriteFrame();
    copy.texture = source.texture;
    copy.rect = new Rect(rx + (width - w) / 2, ry + (height - h) / 2, w, h);
    copy.originalSize = new Size(w, h);
    copy.offset = new Vec2(0, 0);
    copy.packable = false;
    return copy;
}

/**
 * 把 cover 裁切后的图片限制在卡片内。`fitSprite(..., 'cover')` 会按原图比例放大，
 * 直接放在卡片里会顶出上下边界；这里先切图，再按裁切后的比例铺满卡片。
 */
export function clippedSpriteIcon(
    parent: Node,
    name: string,
    frame: SpriteFrame | undefined,
    x: number,
    y: number,
    boxW: number,
    boxH: number,
    mode: 'contain' | 'cover' = 'cover',
    radius = 12,
): Sprite {
    void radius;
    const aspect = boxW / Math.max(1, boxH);
    const fitted = mode === 'cover' ? croppedFrame(frame, aspect) : frame;
    return spriteIcon(parent, name, fitted, x, y, boxW, boxH, mode);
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
    const label = textAt(n, '', 0, 0, size, palette.ink, w - 16, h - 6, false, true);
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
        const nextStroke = stroke ?? (interactable ? '#ffffff2c' : '#3a4652');
        const key = nextFill + '|' + nextStroke + '|' + (interactable ? '1' : '0');
        if (key !== surface) {
            surface = key;
            g.clear();
            g.fillColor = color('#04091099');
            g.roundRect(-w / 2, -h / 2 - 4, w, h, r);
            g.fill();
            g.fillColor = color(nextFill);
            g.roundRect(-w / 2, -h / 2, w, h, r);
            g.fill();
            if (interactable && w > 24 && h > 16) {
                g.strokeColor = color('#ffffff2e');
                g.lineWidth = 1.6;
                g.moveTo(-w / 2 + r * 0.65, h / 2 - 2);
                g.lineTo(w / 2 - r * 0.65, h / 2 - 2);
                g.stroke();
            }
            g.strokeColor = color(nextStroke);
            g.lineWidth = 2.2;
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
        const bottomSafe = 34;
        const scale = Math.min(1, width / 720, Math.max(1, height - safeTop - bottomSafe) / 1100);
        root.setScale(scale, scale, 1);
        root.setPosition(0, (-safeTop + bottomSafe) / 2);
    };
    const setBackdrop = (frame?: SpriteFrame): void => {
        curFrame = frame;
        fitSprite(bgSprite, curFrame, lastW, lastH, 'cover');
        drawOverlay();
    };
    return { root, fit, setBackdrop };
}

export function panelTitle(parent: Node, title: string, sub: string): Label {
    const label = textAt(parent, title, 0, 506, 46, palette.ink, 640, 68, true, true);
    setOutline(label, 3, '#050b12');
    const accent = layer(parent, 'Title accent', 360, 14, 0, 473).addComponent(Graphics);
    accent.strokeColor = color('#5ee8c899');
    accent.lineWidth = 2.2;
    accent.moveTo(-160, 0);
    accent.lineTo(-14, 0);
    accent.moveTo(14, 0);
    accent.lineTo(160, 0);
    accent.stroke();
    accent.fillColor = color('#5ee8c8cc');
    accent.circle(-164, 0, 3);
    accent.circle(164, 0, 3);
    accent.fill();
    accent.fillColor = color(palette.gold);
    accent.moveTo(0, 6);
    accent.lineTo(8, 0);
    accent.lineTo(0, -6);
    accent.lineTo(-8, 0);
    accent.close();
    accent.fill();
    return textAt(parent, sub, 0, 445, 20, palette.muted);
}

const emblemPalette: Record<StatKey, string> = {
    maxHp: '#ff7597',
    regen: '#5ee8c8',
    damage: '#ff8a5c',
    attackSpeed: '#ffd166',
    critRate: '#ff5c8a',
    defenseDodge: '#64c8ff',
    moveSpeed: '#79f2d3',
    luckHarvest: '#f5cc5c',
};

export function drawItemEmblem(g: Graphics, stat: StatKey | undefined, quality: 1 | 2 | 3, muted = false): void {
    g.clear();
    const base = muted ? '#394956'
        : stat ? emblemPalette[stat]
        : quality === 3 ? palette.gold : quality === 2 ? palette.purple : palette.blue;
    const hi = muted ? '#4b5d6b' : '#ffffffaa';
    g.fillColor = color(base + (muted ? '44' : '30'));
    g.circle(0, 0, 21);
    g.fill();
    g.strokeColor = color(base + (muted ? '66' : 'aa'));
    g.lineWidth = 1.6;
    g.circle(0, 0, 21);
    g.stroke();

    g.fillColor = color(base);
    g.strokeColor = color(base);
    if (stat === 'maxHp') {
        g.roundRect(-4, -12, 8, 24, 2);
        g.roundRect(-12, -4, 24, 8, 2);
        g.fill();
    } else if (stat === 'regen') {
        g.roundRect(-10, -10, 20, 15, 5);
        g.fill();
        g.strokeColor = color(hi);
        g.lineWidth = 2;
        g.arc(-4, 9, 4, Math.PI * .3, Math.PI * 1.2, false);
        g.arc(4, 9, 4, Math.PI * .3, Math.PI * 1.2, false);
        g.stroke();
    } else if (stat === 'damage') {
        g.moveTo(0, 15);
        g.lineTo(10, -3);
        g.lineTo(0, -13);
        g.lineTo(-10, -3);
        g.close();
        g.fill();
    } else if (stat === 'attackSpeed') {
        g.moveTo(4, 15);
        g.lineTo(-9, 1);
        g.lineTo(-1, 1);
        g.lineTo(-5, -15);
        g.lineTo(9, -1);
        g.lineTo(1, -1);
        g.close();
        g.fill();
    } else if (stat === 'critRate') {
        g.lineWidth = 2.4;
        g.circle(0, 0, 12);
        g.stroke();
        g.circle(0, 0, 5);
        g.fill();
    } else if (stat === 'defenseDodge') {
        g.moveTo(-11, 11);
        g.lineTo(11, 11);
        g.lineTo(10, -2);
        g.lineTo(0, -14);
        g.lineTo(-10, -2);
        g.close();
        g.fill();
    } else if (stat === 'moveSpeed') {
        g.lineWidth = 3.2;
        g.moveTo(-10, -7); g.lineTo(0, 4); g.lineTo(10, -7);
        g.moveTo(-10, 2); g.lineTo(0, 13); g.lineTo(10, 2);
        g.stroke();
    } else {
        g.circle(0, 0, 12);
        g.fill();
        g.fillColor = color(hi);
        g.circle(-3, 4, 3);
        g.fill();
    }
}

export function statText(key: StatKey, value: number, bonus: boolean): string {
    const percent = key === 'damage' || key === 'attackSpeed' || key === 'critRate';
    const n = Number((percent ? value * 100 : value).toFixed(percent ? 1 : 2));
    return (bonus ? '+' : '') + n + (percent ? '%' : '');
}
