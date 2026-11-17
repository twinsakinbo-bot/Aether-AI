'use client';

import React from 'react';
import { useTheme } from './ThemeProvider';
import { Sun, Moon } from 'lucide-react';
import { Tooltip } from '../ui/Tooltip';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();

  const toggleTheme = () => {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  const label = resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';

  return (
    <Tooltip content={label} side="bottom">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={label}
        className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] ${className}`}
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-color)',
          color: 'var(--text-secondary)',
        }}
      >
        {resolvedTheme === 'dark' ? (
          <Sun className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
        ) : (
          <Moon className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
        )}
      </button>
    </Tooltip>
  );
}
