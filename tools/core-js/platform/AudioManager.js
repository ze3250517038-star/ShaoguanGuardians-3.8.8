"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AudioManager = void 0;
// 每 50ms 最多播放一次，多个命中合并为一个音效。素材尚未加载时由输出端静默跳过。
class AudioManager {
    constructor(output) {
        this.output = output;
        this.last = -Infinity;
        this.previous = { shot: 0, hit: 0, pickup: 0, critical: 0, red: 0 };
        this.previousHurt = 0;
        this.priority = ['fire', 'hit', 'pickup', 'hurt', 'red', 'buy', 'levelup', 'boss', 'ult'];
    }
    start() {
        this.last = -Infinity;
        this.pending = undefined;
        this.previous = { shot: 0, hit: 0, pickup: 0, critical: 0, red: 0 };
        this.previousHurt = 0;
        this.output.playMusic();
    }
    clearPending() { this.pending = undefined; }
    stop() { this.clearPending(); this.output.stopMusic(); }
    /** 大事件音效绕过 50ms 合并节流，保证绝技/升级的即时反馈。 */
    playNow(cue) { this.output.playCue(cue); }
    update(now, feedback, hurt) {
        const cue = feedback.red > this.previous.red ? 'red' : hurt > this.previousHurt ? 'hurt'
            : feedback.pickup > this.previous.pickup ? 'pickup' : feedback.hit > this.previous.hit ? 'hit'
                : feedback.shot > this.previous.shot ? 'fire' : undefined;
        this.previous = { ...feedback };
        this.previousHurt = hurt;
        if (cue && (!this.pending || this.priority.indexOf(cue) > this.priority.indexOf(this.pending)))
            this.pending = cue;
        if (!this.pending || now - this.last < 0.05)
            return;
        this.last = now;
        this.output.playCue(this.pending);
        this.pending = undefined;
    }
}
exports.AudioManager = AudioManager;
