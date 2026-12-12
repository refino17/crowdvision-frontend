import ChartFrame from "./ChartFrame";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";

export default function LinePanel({ title, data = [], lines = [], colors = [], units, labels = {} }) {
  const first = data[0]?.timestamp;
  const last = data.at(-1)?.timestamp;
  const range = first && last ? (first === last ? first : `${first} – ${last}`) : null;
  const seriesColor = (index) => colors[index] || `var(--ws-series-${index % 4 + 1})`;
  const detail = [units, range, data.length ? `${data.length} samples` : null].filter(Boolean).join(" · ");
  return (
    <ChartFrame title={title} data={data} detail={detail}>
      {Object.keys(labels).length > 0 && (
        <ul className="ops-chart-legend" aria-label="Chart series">
          {lines.map((line, index) => <li key={line}><i aria-hidden="true" style={{ backgroundColor: seriesColor(index) }} />{labels[line] || line}</li>)}
        </ul>
      )}
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--ws-border)" />
          <XAxis dataKey="timestamp" stroke="var(--ws-muted)" minTickGap={32} tick={{ fontSize: 12 }} tickFormatter={(value) => String(value).split(/[ T]/).at(-1)} />
          <YAxis stroke="var(--ws-muted)" width={42} tick={{ fontSize: 12 }} />
          <Tooltip contentStyle={{ background: "var(--ws-overlay)", borderColor: "var(--ws-border)" }} labelStyle={{ color: "var(--ws-text)" }} itemStyle={{ color: "var(--ws-text)" }} />
          {lines.map((line, index) => (
            <Line
              key={line}
              type={Object.keys(labels).length ? "linear" : "monotone"}
              dataKey={line}
              name={labels[line] || line}
              stroke={seriesColor(index)}
              strokeWidth={2}
              isAnimationActive={false}
              dot={false}
              activeDot={{ r: 5 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
