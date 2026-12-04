import type { BattleFeedback } from '../core/Types';

export type SoundCue = 'fire' | 'hit' | 'pickup' | 'hurt' | 'red' | 'ult' | 'levelup' | 'boss' | 'buy';
export interface AudioOutput {
    playCue(cue: SoundCue): void;
    playMusic(): void;
    stopMusic(): void;
}

// 每 50ms 最多播放一次，多个命中合并为一个音效。素材尚未加载时由输出端静默跳过。
export class AudioManager {
    private last = -Infinity;
    private previous: Readonly<BattleFeedback> = { shot: 0, hit: 0, pickup: 0, critical: 0, red: 0 };
    private previousHurt = 0;
    private pending?: SoundCue;
    private readonly priority: SoundCue[] = ['fire', 'hit', 'pickup', 'hurt', 'red', 'buy', 'levelup', 'boss', 'ult'];

    constructor(private readonly output: AudioOutput) {}

    start(): void {
        this.last = -Infinity;
        this.pending = undefined;
        this.previous = { shot: 0, hit: 0, pickup: 0, critical: 0, red: 0 };
        this.previousHurt = 0;
        this.output.playMusic();
    }

    clearPending(): void { this.pending = undefined; }
    stop(): void { this.clearPending(); this.output.stopMusic(); }
    /** 大事件音效绕过 50ms 合并节流，保证绝技/升级的即时反馈。 */
    playNow(cue: SoundCue): void { this.output.playCue(cue); }

    update(now: number, feedback: Readonly<BattleFeedback>, hurt: number): void {
        const cue = feedback.red > this.previous.red ? 'red' : hurt > this.previousHurt ? 'hurt'
            : feedback.pickup > this.previous.pickup ? 'pickup' : feedback.hit > this.previous.hit ? 'hit'
                : feedback.shot > this.previous.shot ? 'fire' : undefined;
        this.previous = { ...feedback };
        this.previousHurt = hurt;
        if (cue && (!this.pending || this.priority.indexOf(cue) > this.priority.indexOf(this.pending))) this.pending = cue;
        if (!this.pending || now - this.last < 0.05) return;
        this.last = now;
        this.output.playCue(this.pending);
        this.pending = undefined;
    }
}
