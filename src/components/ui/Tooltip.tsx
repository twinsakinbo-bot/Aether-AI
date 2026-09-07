'use client';

import React from 'react';

export interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
  delay?: boolean;
}

export function Tooltip({
  content,
  children,
  side = 'top',
  className = '',
  delay = false,
}: TooltipProps) {
  if (!content) return <>{children}</>;

  const positionClasses = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
  }[side];

  const arrowClasses = {
    top: 'top-full left-1/2 -translate-x-1/2 border-t-[#0d0d0d] dark:border-t-[#18181b] border-x-transparent border-b-transparent border-4',
    bottom: 'bottom-full left-1/2 -translate-x-1/2 border-b-[#0d0d0d] dark:border-b-[#18181b] border-x-transparent border-t-transparent border-4',
    left: 'left-full top-1/2 -translate-y-1/2 border-l-[#0d0d0d] dark:border-l-[#18181b] border-y-transparent border-r-transparent border-4',
    right: 'right-full top-1/2 -translate-y-1/2 border-r-[#0d0d0d] dark:border-r-[#18181b] border-y-transparent border-l-transparent border-4',
  }[side];

  return (
    <div className={`relative inline-flex group items-center justify-center ${className}`}>
      {children}
      <div
        role="tooltip"
        className={`absolute ${positionClasses} pointer-events-none opacity-0 scale-95 group-hover:opacity-100 group-hover:scale-100 transition-all duration-150 ease-out z-50 ${
          delay ? 'group-hover:delay-150' : ''
        }`}
      >
        <div className="relative px-2.5 py-1 text-[11px] font-medium leading-none text-white bg-[#0d0d0d] dark:bg-[#18181b] border border-white/10 rounded-lg shadow-xl whitespace-nowrap">
          {content}
          <div className={`absolute ${arrowClasses}`} />
        </div>
      </div>
    </div>
  );
}
