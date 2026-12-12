import ChartFrame from "./ChartFrame";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Cell,
} from "recharts";

const barColors = ["var(--ws-series-1)", "var(--ws-series-2)", "var(--ws-series-3)", "var(--ws-series-4)"];

export default function ChartPanel({ title, data = [] }) {
  return (
    <ChartFrame title={title} data={data} detail={data.length ? data.map(({ density_level, count }) => `${density_level}: ${count}`).join(" · ") : "Recorded events by density level"}>
      <ResponsiveContainer width="100%" height={280}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--ws-border)" />
          <XAxis dataKey="density_level" stroke="var(--ws-muted)" />
          <YAxis stroke="var(--ws-muted)" />
          <Tooltip contentStyle={{ background: "var(--ws-overlay)", borderColor: "var(--ws-border)" }} labelStyle={{ color: "var(--ws-text)" }} itemStyle={{ color: "var(--ws-text)" }} />
          <Bar dataKey="count" name="Events" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((_, index) => <Cell key={`cell-${index}`} fill={barColors[index % barColors.length]} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
