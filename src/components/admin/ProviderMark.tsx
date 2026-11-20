'use client';

import React, { useEffect, useState } from 'react';
import { resolveProviderLogo } from '@/lib/gateway/provider-logos';

interface ProviderMarkProps {
  name: string;
  displayName: string;
  apiUrl?: string | null;
  logoUrl?: string | null;
  size?: number;
  className?: string;
}

export function ProviderMark({
  name,
  displayName,
  apiUrl,
  logoUrl,
  size = 28,
  className = '',
}: ProviderMarkProps) {
  const [failed, setFailed] = useState(false);
  const resolved = resolveProviderLogo(name, displayName, apiUrl, logoUrl);

  useEffect(() => {
    setFailed(false);
  }, [resolved.url]);

  if (resolved.url && !failed) {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 rounded-lg overflow-hidden border ${className}`}
        style={{
          width: size,
          height: size,
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-color)',
        }}
        role="img"
        aria-label={displayName || name}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={resolved.url}
          alt={displayName || name}
          width={Math.round(size * 0.75)}
          height={Math.round(size * 0.75)}
          className="object-contain"
          onError={() => setFailed(true)}
          loading="lazy"
        />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 rounded-lg font-medium ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.38),
        background: `hsl(${resolved.hue} 62% 22%)`,
        color: `hsl(${resolved.hue} 80% 72%)`,
        boxShadow: `inset 0 0 0 1px hsl(${resolved.hue} 60% 40% / 0.35)`,
      }}
      role="img"
      aria-label={displayName || name}
    >
      {resolved.initials}
    </span>
  );
}
