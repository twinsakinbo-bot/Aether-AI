import { formatCompact, formatNumber, formatShortDay } from './format';
import type { DailyUsagePoint } from './types';

/**
 * The daily token chart.
 *
 * Plain inline SVG, no chart library. Every colour comes from a CSS variable
 * so the chart reads the same in light and dark themes.
 */

const WIDTH = 760;
const HEIGHT = 260;
const PAD_LEFT = 54;
const PAD_RIGHT = 16;
const PAD_TOP = 18;
const PAD_BOTTOM = 34;

const PLOT_WIDTH = WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = HEIGHT - PAD_TOP - PAD_BOTTOM;

/** Rounds a maximum up to a readable axis top: 1, 2, 5 then 10, 20, 50 ... */
function niceCeil(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalised = value / magnitude;
  const step = normalised <= 1 ? 1 : normalised <= 2 ? 2 : normalised <= 5 ? 5 : 10;
  return step * magnitude;
}

export function DailyTokenChart({ points }: { points: DailyUsagePoint[] }) {
  const data = points.length > 0 ? points : [];

  const total = data.reduce((sum, point) => sum + point.tokens, 0);
  const peak = data.reduce((best, point) => (point.tokens > best.tokens ? point : best), {
    date: '',
    tokens: 0,
    requests: 0,
    errors: 0,
  });
  const maxTokens = data.reduce((max, point) => Math.max(max, point.tokens), 0);
  const axisMax = niceCeil(maxTokens);

  const count = data.length;
  const xFor = (index: number) =>
    count <= 1 ? PAD_LEFT + PLOT_WIDTH / 2 : PAD_LEFT + (index / (count - 1)) * PLOT_WIDTH;
  const yFor = (value: number) => PAD_TOP + PLOT_HEIGHT - (value / axisMax) * PLOT_HEIGHT;

  const linePath = data
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${xFor(index).toFixed(2)},${yFor(point.tokens).toFixed(2)}`)
    .join(' ');

  const baseline = PAD_TOP + PLOT_HEIGHT;
  const areaPath =
    data.length > 0
      ? `${linePath} L${xFor(count - 1).toFixed(2)},${baseline} L${xFor(0).toFixed(2)},${baseline} Z`
      : '';

  const gridValues = [0, 0.25, 0.5, 0.75, 1].map((fraction) => axisMax * fraction);

  // Roughly six date labels, always including the first and the last day.
  const labelEvery = count > 0 ? Math.max(1, Math.round(count / 6)) : 1;
  const labelIndices = data
    .map((_point, index) => index)
    .filter((index) => index % labelEvery === 0 || index === count - 1);

  const columnWidth = count > 1 ? PLOT_WIDTH / (count - 1) : PLOT_WIDTH;

  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 mb-3">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Total
          </span>
          <span className="ml-2 text-sm tabular-nums">{formatNumber(total)} tokens</span>
        </div>
        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Daily average
          </span>
          <span className="ml-2 text-sm tabular-nums">
            {formatNumber(count > 0 ? Math.round(total / count) : 0)} tokens
          </span>
        </div>
        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Busiest day
          </span>
          <span className="ml-2 text-sm tabular-nums">
            {peak.date ? `${formatCompact(peak.tokens)} tokens on ${formatShortDay(peak.date)}` : 'No traffic yet'}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full min-w-[680px] h-auto"
          role="img"
          aria-label={`Tokens used per day over the last ${count} days. Total ${formatNumber(total)} tokens.`}
        >
          <style>{`
            .chart-col .chart-guide { opacity: 0; transition: opacity 0.12s ease; }
            .chart-col:hover .chart-guide { opacity: 1; }
          `}</style>

          {/* gridlines and y labels */}
          {gridValues.map((value) => {
            const y = yFor(value);
            return (
              <g key={`grid-${value}`}>
                <line
                  x1={PAD_LEFT}
                  x2={WIDTH - PAD_RIGHT}
                  y1={y}
                  y2={y}
                  style={{ stroke: 'var(--border-color)', strokeWidth: 1 }}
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

          {/* x labels */}
          {labelIndices.map((index) => (
            <text
              key={`x-${index}`}
              x={xFor(index)}
              y={HEIGHT - PAD_BOTTOM + 20}
              textAnchor="middle"
              fontSize={11}
              style={{ fill: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}
            >
              {formatShortDay(data[index].date)}
            </text>
          ))}

          {/* area and line */}
          {areaPath && (
            <>
              <path d={areaPath} style={{ fill: 'var(--accent)', fillOpacity: 0.12 }} />
              <path
                d={linePath}
                style={{
                  fill: 'none',
                  stroke: 'var(--accent)',
                  strokeWidth: 2,
                  strokeLinejoin: 'round',
                  strokeLinecap: 'round',
                }}
              />
            </>
          )}

          {/* one hoverable column per day */}
          {data.map((point, index) => {
            const x = xFor(index);
            const y = yFor(point.tokens);
            return (
              <g key={point.date} className="chart-col">
                <title>
                  {`${formatShortDay(point.date)}: ${formatNumber(point.tokens)} tokens, ${formatNumber(
                    point.requests
                  )} requests, ${formatNumber(point.errors)} errors`}
                </title>
                <line
                  className="chart-guide"
                  x1={x}
                  x2={x}
                  y1={PAD_TOP}
                  y2={baseline}
                  style={{ stroke: 'var(--accent)', strokeWidth: 1, strokeDasharray: '3 3' }}
                />
                <rect
                  x={x - columnWidth / 2}
                  y={PAD_TOP}
                  width={columnWidth}
                  height={PLOT_HEIGHT}
                  fill="transparent"
                  pointerEvents="all"
                />
                <circle cx={x} cy={y} r={3} style={{ fill: 'var(--accent)' }} pointerEvents="none" />
              </g>
            );
          })}
        </svg>
      </div>

      <p className="text-[11px] mt-2" style={{ color: 'var(--text-muted)' }}>
        Hover a day for its token, request, and error counts. The chart covers the last {count} days.
      </p>
    </div>
  );
}
