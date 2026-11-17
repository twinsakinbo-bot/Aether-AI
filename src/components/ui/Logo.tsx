'use client';

import React from 'react';

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function Logo({ className = '', size = 'md' }: LogoProps) {
  const dim = size === 'sm' ? 'w-5 h-5' : size === 'lg' ? 'w-9 h-9' : 'w-6 h-6';

  return (
    <div className={`shrink-0 ${dim} ${className}`} style={{ color: 'var(--text-primary)' }}>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
        role="img"
        aria-label="Aether"
      >
        <path
          d="M12 3L4 20H7.3L12 9.6L16.7 20H20L12 3Z"
          fill="currentColor"
        />
        <path
          d="M8.6 15.6L12 13.5L15.4 15.6L14.4 17.7L12 16.2L9.6 17.7L8.6 15.6Z"
          style={{ fill: 'var(--accent)' }}
        />
      </svg>
    </div>
  );
}
