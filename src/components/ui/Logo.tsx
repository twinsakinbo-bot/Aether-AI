'use client';

import React from 'react';

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function Logo({ className = '', size = 'md' }: LogoProps) {
  const dim = size === 'sm' ? 'w-5 h-5' : size === 'lg' ? 'w-9 h-9' : 'w-6 h-6';
  const id = `aether-logo-${size}`;

  return (
    <div className={`shrink-0 ${dim} ${className}`}>
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
        role="img"
        aria-label="Aether"
      >
        <defs>
          <linearGradient id={`${id}-fill`} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
            <stop stopColor="#00d4ff" />
            <stop offset="0.55" stopColor="#0066ff" />
            <stop offset="1" stopColor="#0040cc" />
          </linearGradient>
        </defs>

        {/* Rounded-square plate */}
        <rect x="1.5" y="1.5" width="29" height="29" rx="8.5" fill={`url(#${id}-fill)`} />

        {/* Inner highlight for depth */}
        <rect
          x="1.5"
          y="1.5"
          width="29"
          height="29"
          rx="8.5"
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1"
        />

        {/* The "A" glyph — ascending chevron with a crossbar */}
        <path
          d="M9.5 22.5L16 9.5l6.5 13"
          stroke="white"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M12.4 18.2h7.2"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
