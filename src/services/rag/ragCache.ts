import Dexie, { type EntityTable } from 'dexie';

interface CacheEntry {
  id: string;
  data: unknown;
  createdAt: number;
  expiresAt: number;
  lastAccessedAt: number;
  accessCount: number;
}

interface RAGCacheStats {
  totalEntries: number;
  expiredEntries: number;
  hitRate: number;
}

const DEFAULT_TTL = 5 * 60 * 1000;
const DEFAULT_MAX_SIZE = 100;

class RAGCache {
  private db: Dexie & { ragCache: EntityTable<CacheEntry, 'id'> };
  private hits = 0;
  private misses = 0;
  private ttl: number;
  private maxSize: number;

  constructor(ttl = DEFAULT_TTL, maxSize = DEFAULT_MAX_SIZE) {
    this.ttl = ttl;
    this.maxSize = maxSize;

    this.db = new Dexie('DayTrackRAGCache') as Dexie & {
      ragCache: EntityTable<CacheEntry, 'id'>;
    };

    this.db.version(1).stores({
      ragCache: 'id, expiresAt, lastAccessedAt',
    });
  }

  async get<T>(key: string): Promise<T | null> {
    try {
      const entry = await this.db.ragCache.get(key);
      if (!entry) {
        this.misses++;
        return null;
      }

      if (Date.now() > entry.expiresAt) {
        await this.db.ragCache.delete(key);
        this.misses++;
        return null;
      }

      await this.db.ragCache.update(key, {
        lastAccessedAt: Date.now(),
        accessCount: entry.accessCount + 1,
      });

      this.hits++;
      return entry.data as T;
    } catch {
      this.misses++;
      return null;
    }
  }

  async set(key: string, data: unknown, ttl?: number): Promise<void> {
    try {
      const now = Date.now();
      const count = await this.db.ragCache.count();
      if (count >= this.maxSize) {
        await this.evictLRU(Math.floor(this.maxSize * 0.2));
      }

      const entry: CacheEntry = {
        id: key,
        data,
        createdAt: now,
        expiresAt: now + (ttl ?? this.ttl),
        lastAccessedAt: now,
        accessCount: 1,
      };

      await this.db.ragCache.put(entry);
    } catch {
      // Silently fail
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.db.ragCache.delete(key);
    } catch {
      // Silently fail
    }
  }

  async clear(): Promise<void> {
    try {
      await this.db.ragCache.clear();
      this.hits = 0;
      this.misses = 0;
    } catch {
      // Silently fail
    }
  }

  async clearExpired(): Promise<number> {
    try {
      const now = Date.now();
      const expired = await this.db.ragCache
        .where('expiresAt')
        .below(now)
        .toArray();

      const ids = expired.map((e) => e.id);
      await this.db.ragCache.bulkDelete(ids);
      return ids.length;
    } catch {
      return 0;
    }
  }

  async getStats(): Promise<RAGCacheStats> {
    try {
      const totalEntries = await this.db.ragCache.count();
      const now = Date.now();
      const expiredEntries = await this.db.ragCache
        .where('expiresAt')
        .below(now)
        .count();

      const totalRequests = this.hits + this.misses;
      const hitRate = totalRequests > 0 ? this.hits / totalRequests : 0;

      return { totalEntries, expiredEntries, hitRate };
    } catch {
      return { totalEntries: 0, expiredEntries: 0, hitRate: 0 };
    }
  }

  private async evictLRU(count: number): Promise<void> {
    const oldest = await this.db.ragCache
      .orderBy('lastAccessedAt')
      .limit(count)
      .toArray();

    const ids = oldest.map((e) => e.id);
    await this.db.ragCache.bulkDelete(ids);
  }
}

export const ragCache = new RAGCache();
export { RAGCache };
export type { CacheEntry, RAGCacheStats };
