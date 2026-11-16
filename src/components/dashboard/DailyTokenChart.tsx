'use client';

import { useRef, useState } from 'react';
import { formatCompact, formatNumber, formatShortDay } from './format';
import type { DailyUsagePoint } from './types';

/**
 * Interactive daily usage chart with Area / Bar modes, Metric selector
 * (Tokens, Requests, Errors), 7D / 14D / 30D range switcher, and live hover
 * or keyboard inspection card.
 */

const WIDTH = 780;
const HEIGHT = 260;
const PAD_LEFT = 52;
const PAD_RIGHT = 26;
const PAD_TOP = 20;
const PAD_BOTTOM = 34;

const PLOT_WIDTH = WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = HEIGHT - PAD_TOP - PAD_BOTTOM;

type ChartMetric = 'tokens' | 'requests' | 'errors';
type ChartMode = 'area' | 'bars';
type ChartRange = 7 | 14 | 30;

function niceCeil(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 10;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalised = value / magnitude;
  const step = normalised <= 1 ? 1 : normalised <= 2 ? 2 : normalised <= 5 ? 5 : 10;
  return step * magnitude;
}

export function DailyTokenChart({
  points,
  compact = false,
}: {
  points: DailyUsagePoint[];
  compact?: boolean;
}) {
  const [metric, setMetric] = useState<ChartMetric>('tokens');
  const [mode, setMode] = useState<ChartMode>('area');
  const [range, setRange] = useState<ChartRange>(compact ? 14 : 30);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const pointRefs = useRef<Array<SVGGElement | null>>([]);

  const allData = points.length > 0 ? points : [];
  const data = allData.slice(-range);

  const focusPoint = (index: number) => {
    const clamped = Math.max(0, Math.min(data.length - 1, index));
    setHoverIdx(clamped);
    pointRefs.current[clamped]?.focus();
  };

  const valueOf = (p: DailyUsagePoint): number => {
    if (metric === 'requests') return p.requests;
    if (metric === 'errors') return p.errors;
    return p.tokens;
  };

  const totalTokens = data.reduce((sum, p) => sum + p.tokens, 0);
  const totalRequests = data.reduce((sum, p) => sum + p.requests, 0);
  const totalErrors = data.reduce((sum, p) => sum + p.errors, 0);

  const peak = data.reduce(
    (best, point) => (point.tokens > best.tokens ? point : best),
    { date: '', tokens: 0, requests: 0, errors: 0 }
  );

  const maxValue = data.reduce((max, p) => Math.max(max, valueOf(p)), 0);
  const axisMax = niceCeil(maxValue);

  const count = data.length;
  const chartHeight = compact ? 200 : HEIGHT;
  const plotHeight = chartHeight - PAD_TOP - PAD_BOTTOM;
  const xFor = (index: number) =>
    count <= 1 ? PAD_LEFT + PLOT_WIDTH / 2 : PAD_LEFT + (index / (count - 1)) * PLOT_WIDTH;
  const yFor = (value: number) => PAD_TOP + plotHeight - (value / axisMax) * plotHeight;

  const baseline = PAD_TOP + plotHeight;

  // Build smooth cubic bezier path for area mode
  const linePath = (() => {
    if (data.length === 0) return '';
    if (data.length === 1) {
      const x = xFor(0);
      const y = yFor(valueOf(data[0]));
      return `M${x.toFixed(1)},${y.toFixed(1)}`;
    }
    const coords = data.map((p, i) => ({ x: xFor(i), y: yFor(valueOf(p)) }));
    let d = `M${coords[0].x.toFixed(2)},${coords[0].y.toFixed(2)}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const curr = coords[i];
      const next = coords[i + 1];
      const cpx1 = curr.x + (next.x - curr.x) * 0.42;
      const cpy1 = curr.y;
      const cpx2 = curr.x + (next.x - curr.x) * 0.58;
      const cpy2 = next.y;
      d += ` C${cpx1.toFixed(2)},${cpy1.toFixed(2)} ${cpx2.toFixed(2)},${cpy2.toFixed(2)} ${next.x.toFixed(2)},${next.y.toFixed(2)}`;
    }
    return d;
  })();

  const areaPath =
    data.length > 1
      ? `${linePath} L${xFor(count - 1).toFixed(2)},${baseline} L${xFor(0).toFixed(2)},${baseline} Z`
      : '';

  const gridValues = [0, 0.25, 0.5, 0.75, 1].map((f) => axisMax * f);
  const labelEvery = count > 0 ? Math.max(1, Math.round(count / 6)) : 1;
  const labelIndices = (() => {
    const raw = data.map((_p, index) => index).filter((index) => index % labelEvery === 0);
    if (count > 1) {
      const last = count - 1;
      if (raw[raw.length - 1] !== last) {
        if (last - raw[raw.length - 1] < labelEvery) {
          raw.pop();
        }
        raw.push(last);
      }
    }
    return raw;
  })();

  const columnWidth = count > 1 ? PLOT_WIDTH / count : 24;
  const activePoint = hoverIdx !== null && data[hoverIdx] ? data[hoverIdx] : null;
  const strokeColor =
    metric === 'errors'
      ? 'var(--danger)'
      : metric === 'requests'
      ? '#0ea5e9'
      : 'var(--accent)';
  const gradId = compact ? 'aetherChartGradCompact' : 'aetherChartGrad';

  return (
    <div className="space-y-4">
      {/* Top Controls & Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-wider block" style={{ color: 'var(--text-muted)' }}>
              Total ({range}d)
            </span>
            <span className="text-sm sm:text-base font-semibold tabular-nums">
              {formatNumber(totalTokens)} tokens
            </span>
          </div>
          <div>
            <span className="text-[10px] font-mono uppercase tracking-wider block" style={{ color: 'var(--text-muted)' }}>
              Daily Average
            </span>
            <span className="text-sm sm:text-base font-semibold tabular-nums">
              {formatNumber(count > 0 ? Math.round(totalTokens / count) : 0)} tokens
            </span>
          </div>
          <div>
            <span className="text-[10px] font-mono uppercase tracking-wider block" style={{ color: 'var(--text-muted)' }}>
              Requests / Errors
            </span>
            <span className="text-sm sm:text-base font-semibold tabular-nums">
              {formatNumber(totalRequests)} {totalRequests === 1 ? 'call' : 'calls'} ·{' '}
              <span style={{ color: totalErrors > 0 ? 'var(--danger)' : 'var(--success)' }}>
                {formatNumber(totalErrors)} {totalErrors === 1 ? 'error' : 'errors'}
              </span>
            </span>
          </div>
          {!compact && (
            <div className="hidden xl:block">
              <span className="text-[10px] font-mono uppercase tracking-wider block" style={{ color: 'var(--text-muted)' }}>
                Peak Day
              </span>
              <span className="text-sm font-semibold tabular-nums">
                {peak.date && peak.tokens > 0
                  ? `${formatCompact(peak.tokens)} on ${formatShortDay(peak.date)}`
                  : 'No traffic yet'}
              </span>
            </div>
          )}
        </div>

        {/* Metric, Mode & Range Switchers */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            className="inline-flex rounded-lg border p-0.5 text-[11px]"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
          >
            {(['tokens', 'requests', 'errors'] as ChartMetric[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMetric(m)}
                className="px-2.5 py-1 rounded-md capitalize font-medium transition-colors"
                style={{
                  background: metric === m ? 'var(--accent-subtle)' : 'transparent',
                  color: metric === m ? 'var(--accent)' : 'var(--text-muted)',
                  fontWeight: metric === m ? 600 : 500,
                }}
              >
                {m}
              </button>
            ))}
          </div>

          <div
            className="inline-flex rounded-lg border p-0.5 text-[11px]"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
          >
            {(['area', 'bars'] as ChartMode[]).map((cm) => (
              <button
                key={cm}
                type="button"
                onClick={() => setMode(cm)}
                className="px-2 py-1 rounded-md capitalize font-medium transition-colors"
                style={{
                  background: mode === cm ? 'var(--bg-surface)' : 'transparent',
                  color: mode === cm ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {cm}
              </button>
            ))}
          </div>

          <div
            className="inline-flex rounded-lg border p-0.5 text-[11px] font-mono"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
          >
            {([7, 14, 30] as ChartRange[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className="px-2 py-1 rounded-md font-medium transition-colors"
                style={{
                  background: range === r ? 'var(--bg-surface)' : 'transparent',
                  color: range === r ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {r}D
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Hover / Focus Readout Banner */}
      <div
        aria-live="polite"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs min-h-[38px]"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}
      >
        {activePoint ? (
          <>
            <span className="font-mono font-semibold" style={{ color: strokeColor }}>
              {formatShortDay(activePoint.date)} ({activePoint.date})
            </span>
            <div className="flex flex-wrap items-center gap-4 tabular-nums">
              <span>
                <strong style={{ color: 'var(--text-primary)' }}>{formatNumber(activePoint.tokens)}</strong> tokens
              </span>
              <span>
                <strong style={{ color: 'var(--text-primary)' }}>{formatNumber(activePoint.requests)}</strong>{' '}
                {activePoint.requests === 1 ? 'request' : 'requests'}
              </span>
              <span style={{ color: activePoint.errors > 0 ? 'var(--danger)' : 'var(--text-muted)' }}>
                <strong>{formatNumber(activePoint.errors)}</strong>{' '}
                {activePoint.errors === 1 ? 'error' : 'errors'}
              </span>
            </div>
          </>
        ) : (
          <span style={{ color: 'var(--text-muted)' }}>
            Hover, tap, or use arrow keys on the chart to inspect exact token, request, and error counts.
          </span>
        )}
      </div>

      {/* Responsive SVG Chart */}
      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${WIDTH} ${chartHeight}`}
          className="w-full h-auto select-none"
          role="img"
          aria-label={`Usage chart over the last ${count} days. Total ${formatNumber(totalTokens)} tokens.`}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.32" />
              <stop offset="70%" stopColor={strokeColor} stopOpacity="0.06" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines & Y Labels */}
          {gridValues.map((value) => {
            const y = yFor(value);
            return (
              <g key={`grid-${value}`}>
                <line
                  x1={PAD_LEFT}
                  x2={WIDTH - PAD_RIGHT}
                  y1={y}
                  y2={y}
                  stroke="var(--border-subtle)"
                  strokeDasharray={value === 0 ? undefined : '3 3'}
                  strokeWidth={1}
                />
                <text
                  x={PAD_LEFT - 10}
                  y={y + 4}
                  textAnchor="end"
                  fontSize={11}
                  style={{ fill: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}
                >
                  {formatCompact(value)}
                </text>
              </g>
            );
          })}

          {/* X Axis Date Labels */}
          {labelIndices.map((index) => (
            <text
              key={`x-${index}`}
              x={xFor(index)}
              y={chartHeight - PAD_BOTTOM + 21}
              textAnchor={
                count <= 1 ? 'middle' : index === count - 1 ? 'end' : index === 0 ? 'start' : 'middle'
              }
              fontSize={11}
              style={{ fill: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}
            >
              {formatShortDay(data[index].date)}
            </text>
          ))}

          {/* Mode: Area or Bars */}
          {mode === 'area' ? (
            <>
              {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}
            </>
          ) : (
            data.map((point, index) => {
              const val = valueOf(point);
              const x = xFor(index);
              const y = yFor(val);
              const h = Math.max(val > 0 ? 3 : 0, baseline - y);
              const bw = Math.max(6, Math.min(22, columnWidth * 0.62));
              const isHovered = hoverIdx === index;
              return (
                <rect
                  key={`bar-${point.date}`}
                  x={x - bw / 2}
                  y={baseline - h}
                  width={bw}
                  height={h}
                  rx={4}
                  fill={strokeColor}
                  fillOpacity={isHovered ? 1 : 0.72}
                />
              );
            })
          )}

          {/* Interactive Hover & Keyboard-Accessible Day Columns */}
          {data.map((point, index) => {
            const val = valueOf(point);
            const x = xFor(index);
            const y = yFor(val);
            const isHovered = hoverIdx === index;
            const ariaSummary = `${formatShortDay(point.date)}: ${formatNumber(point.tokens)} tokens, ${formatNumber(point.requests)} requests, ${formatNumber(point.errors)} errors`;
            return (
              <g
                key={point.date}
                ref={(el) => {
                  pointRefs.current[index] = el;
                }}
                tabIndex={0}
                role="button"
                aria-label={ariaSummary}
                aria-pressed={isHovered}
                onMouseEnter={() => setHoverIdx(index)}
                onFocus={() => setHoverIdx(index)}
                onBlur={() => setHoverIdx((curr) => (curr === index ? null : curr))}
                onClick={() => setHoverIdx(index)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    focusPoint(index + 1);
                  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    focusPoint(index - 1);
                  } else if (e.key === 'Home') {
                    e.preventDefault();
                    focusPoint(0);
                  } else if (e.key === 'End') {
                    e.preventDefault();
                    focusPoint(data.length - 1);
                  } else if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setHoverIdx(index);
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                {isHovered && (
                  <line
                    x1={x}
                    x2={x}
                    y1={PAD_TOP}
                    y2={baseline}
                    stroke={strokeColor}
                    strokeWidth={1.2}
                    strokeDasharray="3 3"
                  />
                )}
                <rect
                  x={x - columnWidth / 2}
                  y={PAD_TOP}
                  width={columnWidth}
                  height={plotHeight}
                  fill="transparent"
                />
                {mode === 'area' && (
                  <>
                    {isHovered && (
                      <circle
                        cx={x}
                        cy={y}
                        r={8}
                        fill="none"
                        stroke={strokeColor}
                        strokeOpacity={0.35}
                        strokeWidth={2}
                      />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={isHovered ? 5 : val > 0 ? 3.2 : 2}
                      fill={isHovered ? 'var(--bg-surface)' : strokeColor}
                      stroke={strokeColor}
                      strokeWidth={isHovered ? 2.5 : 0}
                    />
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
