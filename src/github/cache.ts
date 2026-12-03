import "server-only";

import { createHash } from "node:crypto";

import type { ContributionSnapshot, PublicRepoBaseline } from "@/core";

interface CacheEntry<V> {
  value: V;
  expiresAt: number;
}

export interface TtlCacheOptions {
  ttlMs: number;
  maxEntries?: number;
  now?: () => number;
}

/**
 * Simple bounded in-memory TTL cache for server-only GitHub metadata responses.
 * Never stores errors or raw credentials.
 */
export class TtlCache<V> {
  private readonly store = new Map<string, CacheEntry<V>>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(options: TtlCacheOptions) {
    this.ttlMs = options.ttlMs;
    this.maxEntries = options.maxEntries ?? 100;
    this.now = options.now ?? (() => Date.now());
  }

  get(key: string): V | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      return undefined;
    }

    if (this.now() >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }

    return entry.value;
  }

  set(key: string, value: V): void {
    if (this.ttlMs <= 0 || this.maxEntries <= 0) {
      return;
    }

    const now = this.now();
    // Refresh insertion order if updating an existing key.
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      // Evict expired entries first, then oldest entry.
      for (const [existingKey, existingEntry] of this.store.entries()) {
        if (now >= existingEntry.expiresAt) {
          this.store.delete(existingKey);
        }
      }
      if (this.store.size >= this.maxEntries) {
        const oldestKey = this.store.keys().next().value;
        if (oldestKey !== undefined) {
          this.store.delete(oldestKey);
        }
      }
    }

    this.store.set(key, {
      value,
      expiresAt: now + this.ttlMs,
    });
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }
}

/**
 * Produces a short, non-reversible SHA-256 fingerprint of a token so distinct
 * tokens never share cache entries and raw tokens are never stored as cache keys.
 */
export function fingerprintToken(token: string): string {
  return createHash("sha256").update(token).digest("hex").slice(0, 16);
}

export const USER_SNAPSHOT_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const PUBLIC_BASELINES_TTL_MS = 60 * 60 * 1000; // 60 minutes

export const userSnapshotCache = new TtlCache<ContributionSnapshot>({
  ttlMs: USER_SNAPSHOT_TTL_MS,
  maxEntries: 100,
});

export const publicBaselinesCache = new TtlCache<PublicRepoBaseline[]>({
  ttlMs: PUBLIC_BASELINES_TTL_MS,
  maxEntries: 50,
});

export function clearGitHubCaches(): void {
  userSnapshotCache.clear();
  publicBaselinesCache.clear();
}
