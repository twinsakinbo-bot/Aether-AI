import React from 'react';
import type { DailyUsagePoint } from './types';
import { formatCompact, formatDayLabel, formatNumber } from './ui';

/**
 * Daily token usage for the last 30 days.
 *
 * The chart is inline SVG so it needs no chart library and no client
 * JavaScript. Every colour comes from a design token, so it reads correctly
 * in both themes, and the viewBox keeps it sharp at any width.
 */
export function UsageChart({ data }: { data: DailyUsagePoint[] }) {
  const days = Math.max(data.length, 1);
  const step = 24;
  const width = step * days;
  const height = 180;
  const padding = { top: 14, bottom: 26 };
  const plotHeight = height - padding.top - padding.bottom;
  const barWidth = 14;

  const max = Math.max(1, ...data.map((point) => point.tokens));
  const total = data.reduce((sum, point) => sum + point.tokens, 0);
  const peak = data.reduce<DailyUsagePoint | null>(
    (best, point) => (best === null || point.tokens > best.tokens ? point : best),
    null
  );

  const labelIndexes = new Set([0, Math.floor(days / 2), days - 1]);

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <p className="text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
          Tokens per day
        </p>
        <p className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
          {formatNumber(total)} tokens in {days} days
          {peak ? ` · peak ${formatCompact(peak.tokens)} on ${formatDayLabel(peak.date)}` : ''}
        </p>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto"
        role="img"
        aria-label={`Daily token usage for the last ${days} days. Total ${formatNumber(total)} tokens.`}
        preserveAspectRatio="xMidYMid meet"
      >
        {[0, 0.5, 1].map((fraction) => {
          const y = padding.top + plotHeight * (1 - fraction);
          return (
            <line
              key={fraction}
              x1={0}
              x2={width}
              y1={y}
              y2={y}
              stroke={fraction === 0 ? 'var(--border-color)' : 'var(--border-subtle)'}
              strokeWidth={1}
            />
          );
        })}

        {data.map((point, index) => {
          const ratio = point.tokens / max;
          const barHeight = Math.max(point.tokens > 0 ? 2 : 0, plotHeight * ratio);
          const x = index * step + (step - barWidth) / 2;
          const y = padding.top + plotHeight - barHeight;
          const isLast = index === data.length - 1;

          return (
            <g key={point.date}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                rx={2}
                fill={isLast ? 'var(--accent-hover)' : 'var(--accent)'}
                opacity={point.tokens === 0 ? 0.15 : 1}
              >
                <title>
                  {`${point.date}: ${formatNumber(point.tokens)} tokens, ${formatNumber(
                    point.requests
                  )} requests, ${formatNumber(point.errors)} errors`}
                </title>
              </rect>
            </g>
          );
        })}

        {data.map((point, index) => {
          if (!labelIndexes.has(index)) return null;
          const x = index * step + step / 2;
          return (
            <text
              key={`label-${point.date}`}
              x={x}
              y={height - 8}
              textAnchor="middle"
              fontSize={10}
              fill="var(--text-muted)"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {formatDayLabel(point.date)}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
