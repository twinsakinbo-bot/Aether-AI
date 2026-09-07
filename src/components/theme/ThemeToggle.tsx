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
        className={`p-2 rounded-xl border transition-all ${
          resolvedTheme === 'dark'
            ? 'bg-slate-900 border-slate-800 text-amber-400 hover:bg-slate-800 hover:text-amber-300'
            : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
        } ${className}`}
      >
        {resolvedTheme === 'dark' ? (
          <Sun className="w-4 h-4" />
        ) : (
          <Moon className="w-4 h-4" />
        )}
      </button>
    </Tooltip>
  );
}
