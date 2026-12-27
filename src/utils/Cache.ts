import type { File } from '@babel/types';

interface CacheEntry {
    ast: File;
    timestamp: number;
    source: string;
}

export class ASTCache {
    private static readonly CACHE_LIFETIME = 30000;
    private static readonly MAX_CACHE_SIZE = 5;
    private cache = new Map<string, CacheEntry>();

    set(uri: string, ast: File, source: string): void {
        if (this.cache.size >= ASTCache.MAX_CACHE_SIZE) {
            const oldestKey = Array.from(this.cache.entries())
                .sort(([, a], [, b]) => a.timestamp - b.timestamp)[0][0];
            this.cache.delete(oldestKey);
        }

        this.cache.set(uri, {
            ast,
            timestamp: Date.now(),
            source
        });
    }

    get(uri: string, source: string): File | null {
        const entry = this.cache.get(uri);
        if (!entry) { return null; }

        const isExpired = Date.now() - entry.timestamp > ASTCache.CACHE_LIFETIME;
        // Compare text, not versions: versions restart when a file is reopened, and converters
        // slice the source by the tree's positions.
        const isStale = source !== entry.source;

        if (isExpired || isStale) {
            this.cache.delete(uri);
            return null;
        }

        entry.timestamp = Date.now();
        return entry.ast;
    }

    clear(): void {
        this.cache.clear();
    }
}

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */