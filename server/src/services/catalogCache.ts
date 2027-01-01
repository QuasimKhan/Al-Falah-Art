// Public navigation only. Never cache stock, prices, addresses or identity.
export interface CacheAdapter {
    get(key: string): Promise<string | undefined>;
    set(key: string, json: string, ttlMs: number): Promise<void>;
}

export class MemoryCache implements CacheAdapter {
    private entries = new Map<string, { json: string; expires: number; size: number }>();
    private bytes = 0;
    constructor(
        private maxEntries = 32,
        private maxBytes = 1024 * 1024,
        private clock = Date.now,
    ) {}
    private drop(key: string) {
        this.bytes -= this.entries.get(key)?.size ?? 0;
        this.entries.delete(key);
    }
    async get(key: string) {
        const item = this.entries.get(key);
        if (!item) return;
        if (item.expires <= this.clock()) {
            this.drop(key);
            return;
        }
        this.entries.delete(key);
        this.entries.set(key, item);
        return item.json;
    }
    async set(key: string, json: string, ttlMs: number) {
        const size = Buffer.byteLength(key) + Buffer.byteLength(json);
        this.drop(key);
        if (size > this.maxBytes || ttlMs <= 0 || !this.maxEntries) return;
        while (this.entries.size && (this.bytes + size > this.maxBytes || this.entries.size >= this.maxEntries))
            this.drop(this.entries.keys().next().value!);
        this.entries.set(key, { json, size, expires: this.clock() + ttlMs });
        this.bytes += size;
    }
}
