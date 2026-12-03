// 池只负责闲置对象。调用方移出活动列表后归还一次；take 后先填完所有可变字段。
export class ObjectPool<T> {
    private readonly idle: T[] = [];
    constructor(private readonly make: () => T, private readonly reset: (item: T) => void, private readonly keep = 512, private readonly discard?: (item: T) => void) { }
    take(): T { return this.idle.pop() ?? this.make(); }
    give(item: T): void {
        this.reset(item);
        if (this.idle.length < this.keep)
            this.idle.push(item);
        else
            this.discard?.(item);
    }
    clear(): void {
        for (const item of this.idle)
            this.discard?.(item);
        this.idle.length = 0;
    }
}
