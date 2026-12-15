import { DailyGraphPoint } from '../lib/calculations';
import { formatShortDate } from '../lib/date';

interface ScreenTimeChartProps {
  points: DailyGraphPoint[];
  baselineMin: number;
}

export function ScreenTimeChart({ points, baselineMin }: ScreenTimeChartProps) {
  const width = 340;
  const height = 162;
  const padLeft = 30;
  const padRight = 10;
  const padTop = 14;
  const padBottom = 26;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxDataMin = points.reduce((acc, p) => {
    const actual = p.actualMin ?? 0;
    return Math.max(acc, actual, p.targetMin);
  }, baselineMin);
  const maxHours = Math.max(8, Math.ceil(maxDataMin / 120) * 2);
  const maxMin = maxHours * 60;

  const xForIndex = (i: number) => {
    if (points.length <= 1) return padLeft + plotW / 2;
    return padLeft + (i / (points.length - 1)) * plotW;
  };
  const yForMin = (min: number) =>
    padTop + plotH - (Math.min(maxMin, Math.max(0, min)) / maxMin) * plotH;

  const targetPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xForIndex(i).toFixed(1)} ${yForMin(p.targetMin).toFixed(1)}`)
    .join(' ');

  const barWidth = Math.max(7, Math.min(14, plotW / Math.max(1, points.length) - 5));
  const yTicks = [0, Math.round(maxHours / 2), maxHours];

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label="直近14日間のスクリーンタイム実績と目標の推移"
        style={{ display: 'block', overflow: 'visible' }}
      >
        <defs>
          <linearGradient id="barAccentGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#78caa9" />
            <stop offset="100%" stopColor="#4f9b7f" />
          </linearGradient>
        </defs>

        {yTicks.map((h) => {
          const y = yForMin(h * 60);
          return (
            <g key={h}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="1"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="10"
                fill="#5b6776"
              >
                {h}h
              </text>
            </g>
          );
        })}

        {points.map((p, i) => {
          if (p.actualMin === null) return null;
          const cx = xForIndex(i);
          const y = yForMin(p.actualMin);
          const h = Math.max(3, padTop + plotH - y);
          const withinTarget = p.actualMin <= p.targetMin;
          return (
            <rect
              key={p.dateKey}
              x={cx - barWidth / 2}
              y={y}
              width={barWidth}
              height={h}
              rx={3}
              fill={withinTarget ? 'url(#barAccentGrad)' : 'rgba(132, 146, 163, 0.36)'}
            />
          );
        })}

        <path
          d={targetPath}
          fill="none"
          stroke="rgba(240, 244, 248, 0.62)"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />

        {points.map((p, i) => {
          if (i !== 0 && i !== Math.floor(points.length / 2) && i !== points.length - 1) {
            return null;
          }
          return (
            <text
              key={p.dateKey}
              x={xForIndex(i)}
              y={height - 6}
              textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
              fontSize="10"
              fill="#8492a3"
            >
              {formatShortDate(p.dateKey)}
            </text>
          );
        })}
      </svg>

      <div
        style={{
          display: 'flex',
          gap: 14,
          marginTop: 10,
          fontSize: 11,
          color: 'var(--text-muted)',
        }}
      >
        <span><span style={{ color: '#62b597' }}>●</span> 目標以下</span>
        <span><span style={{ color: '#6a7685' }}>●</span> 目標より多め</span>
        <span>--- 目標ライン</span>
      </div>
    </div>
  );
}
