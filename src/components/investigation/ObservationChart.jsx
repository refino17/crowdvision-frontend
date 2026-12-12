import { memo, useMemo } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import ChartFrame from "../charts/ChartFrame";
import TableScroll from "../tables/TableScroll";
import { formatMeasurement, measurement } from "../../utils/investigation";

function axisLabel(value, mode, span) {
  if (mode === "order") return value;
  const timestamp = new Date(value).toISOString();
  return span >= 86400000 ? timestamp.slice(5, 10) : timestamp.slice(11, span < 120000 ? 19 : 16);
}

export default memo(function ObservationChart({ title, timeline, series, unit, lead = false }) {
  const { rows, mode } = timeline;
  const points = useMemo(() => rows.map((row) => ({
    ...row,
    ...Object.fromEntries(series.map(({ key }) => [key, measurement(row[key])])),
  })), [rows, series]);
  const counts = series.map(({ key }) => points.filter((row) => row[key] !== null).length);
  const first = points[0];
  const last = points.at(-1);
  const span = first ? last.chartPosition - first.chartPosition : 0;
  const domain = span > 0 ? ["dataMin", "dataMax"] : [first?.chartPosition - 1, first?.chartPosition + 1];
  const detail = `${unit} · ${points.length} records · ${mode === "order" ? "Record order" : mode === "absolute" ? "Elapsed time · axis in UTC" : "Reported clock time · timezone unavailable"}`;
  return (
    <ChartFrame title={title} data={counts.some(Boolean) ? points : []} detail={detail} empty="No measurements available for this chart.">
      <ul className="ops-chart-legend investigation-legend" aria-label="Chart series and sample counts">
        {series.map(({ key, label, color, outline }, index) => (
          <li key={key}><i aria-hidden="true" className={outline ? "is-outline" : ""} style={{ "--series-color": color }} />
            {label} · {counts[index]} samples</li>
        ))}
      </ul>
      <ResponsiveContainer width="100%" height={lead ? 300 : 214} minWidth={0}>
        <LineChart data={points} margin={{ top: 10, right: 20, bottom: 4, left: 0 }} accessibilityLayer
          title={title} desc={`${detail}. Use the arrow keys to inspect samples or open the data table below.`}>
          <CartesianGrid vertical={false} stroke="var(--ws-border)" />
          <XAxis dataKey="chartPosition" type="number" domain={domain} tickCount={5} minTickGap={24}
            ticks={span === 0 ? [first?.chartPosition] : undefined}
            allowDecimals={false} tick={{ fill: "var(--ws-muted)", fontSize: 11 }}
            tickFormatter={(value) => axisLabel(value, mode, span)} />
          <YAxis width={44} allowDecimals={false} tickCount={5} tick={{ fill: "var(--ws-muted)", fontSize: 11 }} />
          <Tooltip labelFormatter={(_, payload) => payload?.[0]?.payload.timestamp || "Timestamp unavailable"}
            formatter={(value, name) => [formatMeasurement(value), name]}
            contentStyle={{ background: "var(--ws-overlay)", borderColor: "var(--ws-border)" }}
            labelStyle={{ color: "var(--ws-text)" }} itemStyle={{ color: "var(--ws-text)" }} />
          {series.map(({ key, label, color, outline }) => (
            <Line key={key} dataKey={key} name={label} stroke={color} strokeWidth={0} legendType="none"
              dot={{ r: outline ? 4.5 : 2.75, fill: outline ? "none" : color, stroke: color, strokeWidth: outline ? 1.5 : 0 }}
              activeDot={{ r: 6, fill: color }} isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
      <p className="ops-meta investigation-range">{mode === "order" ? "First / last reported" : "Recorded range"} · {first?.timestamp || "Unavailable"} — {last?.timestamp || "Unavailable"}</p>
      <details className="investigation-chart-data">
        <summary>Recorded data and values</summary>
        <TableScroll title={`${title} data`} className="investigation-chart-table">
          <table>
            <thead><tr><th scope="col">Reported timestamp</th>{series.map(({ key, label }) => <th key={key} scope="col">{label}</th>)}</tr></thead>
            <tbody>{points.map((row, index) => (
              <tr key={index}><td>{row.timestamp || "Unavailable"}</td>{series.map(({ key }) => <td key={key}>{formatMeasurement(row[key])}</td>)}</tr>
            ))}</tbody>
          </table>
        </TableScroll>
      </details>
    </ChartFrame>
  );
});
