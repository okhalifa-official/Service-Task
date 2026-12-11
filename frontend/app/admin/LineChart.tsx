// Hand-written SVG line chart (no chart library) with two series on two y-axes, ticks and a legend.
// Serves Part 2: messages/min and connected users over the last 5 minutes.
export interface ChartPoint {
  t: number; // timestamp (ms)
  messages: number; // messages per minute (left axis)
  users: number; // connected users (right axis)
}

interface LineChartProps {
  points: ChartPoint[];
  windowMs: number;
}

const WIDTH = 720;
const HEIGHT = 300;
const MARGIN = { top: 16, right: 52, bottom: 42, left: 52 };
const INNER_W = WIDTH - MARGIN.left - MARGIN.right;
const INNER_H = HEIGHT - MARGIN.top - MARGIN.bottom;
const MESSAGES_COLOR = '#55d5ac';
const USERS_COLOR = '#6cb4ff';
const INTERVALS = 4;

// Pick a "nice" integer step so the axis has INTERVALS equal intervals covering the data.
function niceScale(maxValue: number): { max: number; ticks: number[] } {
  const raw = Math.max(maxValue, 1) / INTERVALS;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map(m => m * magnitude).find(candidate => candidate >= raw) ?? raw);
  return { max: step * INTERVALS, ticks: Array.from({ length: INTERVALS + 1 }, (_, i) => i * step) };
}

export default function LineChart({ points, windowMs }: LineChartProps) {
  if (points.length === 0) return <p className="muted">Waiting for the first snapshot...</p>;

  const end = points[points.length - 1].t;
  const start = end - windowMs;
  const left = niceScale(Math.max(...points.map(p => p.messages)));
  const right = niceScale(Math.max(...points.map(p => p.users)));

  const x = (t: number): number => MARGIN.left + ((t - start) / windowMs) * INNER_W;
  const yLeft = (v: number): number => MARGIN.top + INNER_H - (v / left.max) * INNER_H;
  const yRight = (v: number): number => MARGIN.top + INNER_H - (v / right.max) * INNER_H;
  const path = (project: (p: ChartPoint) => number): string =>
    points.map(p => `${x(p.t).toFixed(1)},${project(p).toFixed(1)}`).join(' ');

  const last = points[points.length - 1];
  const minutes = Array.from({ length: windowMs / 60000 + 1 }, (_, i) => i);

  return <div className="chart">
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-labelledby="chart-title chart-desc">
      <title id="chart-title">Messages per minute and connected users, last 5 minutes</title>
      <desc id="chart-desc">{`Latest values: ${last.messages} messages per minute and ${last.users} connected users.`}</desc>

      {/* horizontal grid lines + left axis (messages/min) + right axis (users) */}
      {left.ticks.map((value, i) => (
        <g key={value}>
          <line x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={yLeft(value)} y2={yLeft(value)} stroke="#26364a" strokeWidth="1" />
          <text x={MARGIN.left - 8} y={yLeft(value) + 4} textAnchor="end" fontSize="11" fill={MESSAGES_COLOR}>{value}</text>
          <text x={WIDTH - MARGIN.right + 8} y={yRight(right.ticks[i]) + 4} fontSize="11" fill={USERS_COLOR}>{right.ticks[i]}</text>
        </g>
      ))}

      {/* x axis: minutes before the latest snapshot */}
      {minutes.map(m => {
        const t = end - (minutes.length - 1 - m) * 60000;
        return (
          <g key={m}>
            <line x1={x(t)} x2={x(t)} y1={MARGIN.top + INNER_H} y2={MARGIN.top + INNER_H + 5} stroke="#9caebe" />
            <text x={x(t)} y={MARGIN.top + INNER_H + 19} textAnchor="middle" fontSize="11" fill="#9caebe">
              {m === minutes.length - 1 ? 'now' : `-${minutes.length - 1 - m}m`}
            </text>
          </g>
        );
      })}
      <line x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={MARGIN.top + INNER_H} y2={MARGIN.top + INNER_H} stroke="#9caebe" />

      <text x={MARGIN.left} y={11} fontSize="11" fill={MESSAGES_COLOR}>messages / min</text>
      <text x={WIDTH - MARGIN.right} y={11} textAnchor="end" fontSize="11" fill={USERS_COLOR}>connected users</text>

      {/* the two series; users is dashed so the lines differ by more than colour */}
      <polyline points={path(p => yLeft(p.messages))} fill="none" stroke={MESSAGES_COLOR} strokeWidth="2" strokeLinejoin="round" />
      <polyline points={path(p => yRight(p.users))} fill="none" stroke={USERS_COLOR} strokeWidth="2" strokeDasharray="6 4" strokeLinejoin="round" />
      <circle cx={x(last.t)} cy={yLeft(last.messages)} r="3.5" fill={MESSAGES_COLOR} />
      <circle cx={x(last.t)} cy={yRight(last.users)} r="3.5" fill={USERS_COLOR} />
    </svg>
    <ul className="legend">
      <li><svg width="28" height="10" aria-hidden="true"><line x1="0" x2="28" y1="5" y2="5" stroke={MESSAGES_COLOR} strokeWidth="2" /></svg> Messages per minute (left axis)</li>
      <li><svg width="28" height="10" aria-hidden="true"><line x1="0" x2="28" y1="5" y2="5" stroke={USERS_COLOR} strokeWidth="2" strokeDasharray="6 4" /></svg> Connected users (right axis)</li>
    </ul>
  </div>;
}
