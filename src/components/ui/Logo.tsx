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
          <linearGradient id={`${id}-bg`} x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#0b1528" />
            <stop offset="0.55" stopColor="#070d19" />
            <stop offset="1" stopColor="#04070e" />
          </linearGradient>
          <linearGradient id={`${id}-beam`} x1="8" y1="6" x2="24" y2="25" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#60a5fa" />
            <stop offset="0.5" stopColor="#2b8bff" />
            <stop offset="1" stopColor="#0052cc" />
          </linearGradient>
          <linearGradient id={`${id}-rim`} x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="rgba(96, 165, 250, 0.55)" />
            <stop offset="0.5" stopColor="rgba(43, 139, 255, 0.22)" />
            <stop offset="1" stopColor="rgba(255, 255, 255, 0.08)" />
          </linearGradient>
        </defs>

        {/* Obsidian squircle base */}
        <rect x="1.5" y="1.5" width="29" height="29" rx="8.5" fill={`url(#${id}-bg)`} />

        {/* Specular outer rim */}
        <rect
          x="1.5"
          y="1.5"
          width="29"
          height="29"
          rx="8.5"
          fill="none"
          stroke={`url(#${id}-rim)`}
          strokeWidth="1.15"
        />

        {/* Ambient apex glow */}
        <circle cx="16" cy="11" r="6.5" fill="#2b8bff" fillOpacity="0.16" />

        {/* Architectural Prism 'A' left & right wings */}
        <path
          d="M16 7.2L8.4 23.2H11.9L16 14.1L20.1 23.2H23.6L16 7.2Z"
          fill="white"
        />

        {/* Gateway routing bridge (electric blue) */}
        <path
          d="M11.6 18.4L16 15.8L20.4 18.4L19.1 20.8L16 18.9L12.9 20.8L11.6 18.4Z"
          fill={`url(#${id}-beam)`}
        />

        {/* Apex routing node */}
        <circle cx="16" cy="7.2" r="1.45" fill="#60a5fa" />
      </svg>
    </div>
  );
}
