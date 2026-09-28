'use client';

import React from 'react';

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md';
}

export function Logo({ className = '', size = 'md' }: LogoProps) {
  const dim = size === 'sm' ? 'w-5 h-5' : 'w-6 h-6';
  return (
    <div className={`shrink-0 ${dim} ${className}`}>
      <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
        <path d="M12 3L3 21h18L12 3z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M8.5 14h7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}
