'use client';

import { useEffect, useState } from 'react';

export type LiveGatewayState = 'operational' | 'degraded' | 'down';

export interface LiveGatewaySnapshot {
  state: LiveGatewayState;
  modelsPublished: number;
  successRate: number;
}

const CACHE_TTL_MS = 20_000;
let cachedSnapshot: { data: LiveGatewaySnapshot; expiresAt: number } | null = null;
let inflightRequest: Promise<LiveGatewaySnapshot | null> | null = null;

async function fetchGatewaySnapshot(): Promise<LiveGatewaySnapshot | null> {
  if (cachedSnapshot && cachedSnapshot.expiresAt > Date.now()) {
    return cachedSnapshot.data;
  }
  if (inflightRequest) return inflightRequest;

  inflightRequest = fetch('/api/status', { cache: 'no-store' })
    .then(async (res) => {
      if (!res.ok) return null;
      const body = (await res.json().catch(() => null)) as {
        data?: {
          state?: LiveGatewayState;
          healthy?: boolean;
          modelsPublished?: number;
          successRate?: number;
        };
      } | null;
      const data = body?.data;
      if (!data) return null;
      const state: LiveGatewayState =
        data.state === 'down' || data.state === 'degraded' || data.state === 'operational'
          ? data.state
          : data.healthy === false
            ? 'down'
            : 'operational';
      const snapshot: LiveGatewaySnapshot = {
        state,
        modelsPublished: typeof data.modelsPublished === 'number' ? data.modelsPublished : 0,
        successRate: typeof data.successRate === 'number' ? data.successRate : 1,
      };
      cachedSnapshot = { data: snapshot, expiresAt: Date.now() + CACHE_TTL_MS };
      return snapshot;
    })
    .catch(() => null)
    .finally(() => {
      inflightRequest = null;
    });

  return inflightRequest;
}

export function useLiveStatus(): LiveGatewaySnapshot {
  const [snapshot, setSnapshot] = useState<LiveGatewaySnapshot>({
    state: 'operational',
    modelsPublished: 0,
    successRate: 1,
  });

  useEffect(() => {
    let cancelled = false;
    if (cachedSnapshot && cachedSnapshot.expiresAt > Date.now()) {
      setSnapshot(cachedSnapshot.data);
      return;
    }
    fetchGatewaySnapshot().then((next) => {
      if (!cancelled && next) setSnapshot(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return snapshot;
}
