"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ObjectPool = void 0;
// 池只负责闲置对象。调用方移出活动列表后归还一次；take 后先填完所有可变字段。
class ObjectPool {
    constructor(make, reset, keep = 512, discard) {
        this.make = make;
        this.reset = reset;
        this.keep = keep;
        this.discard = discard;
        this.idle = [];
    }
    take() { return this.idle.pop() ?? this.make(); }
    give(item) {
        this.reset(item);
        if (this.idle.length < this.keep)
            this.idle.push(item);
        else
            this.discard?.(item);
    }
    clear() {
        for (const item of this.idle)
            this.discard?.(item);
        this.idle.length = 0;
    }
}
exports.ObjectPool = ObjectPool;
