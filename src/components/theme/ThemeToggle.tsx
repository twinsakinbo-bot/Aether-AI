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

  const label = `Switch to ${resolvedTheme === 'dark' ? 'Light' : 'Dark'} mode`;

  return (
    <Tooltip content={label} side="top">
      <button
        onClick={toggleTheme}
        aria-label={label}
        className={`p-2 rounded-xl border transition-colors ${className}`}
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-color)',
          color: 'var(--text-secondary)',
        }}
      >
        {resolvedTheme === 'dark' ? (
          <Sun className="w-4 h-4" style={{ color: 'var(--accent)' }} />
        ) : (
          <Moon className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
        )}
      </button>
    </Tooltip>
  );
}
