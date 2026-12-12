import { useMemo, useState } from "react";
import PageHeader from "../components/common/PageHeader";
import StatCard from "../components/common/StatCard";
import Feedback from "../components/common/Feedback";
import DetailList from "../components/operations/DetailList";
import InvestigationStatus from "../components/investigation/InvestigationStatus";
import ObservationChart from "../components/investigation/ObservationChart";
import { chartTimeline, densityBreakdown, formatMeasurement, hasInvestigationData, measurement } from "../utils/investigation";
import "../styles/workspace/investigation.css";

const people = { key: "total_people", label: "Recorded people", color: "var(--ws-series-1)" };
const occupancy = { key: "occupancy", label: "Recorded occupancy", color: "var(--ws-series-2)" };
const peopleSeries = [people];
const occupancySeries = [
  { key: "peak_occupancy", label: "Reported running peak", color: "var(--ws-series-3)", outline: true },
  occupancy,
];
const peopleForecast = [people, { key: "predicted_people", label: "Predicted people", color: "var(--ws-series-4)", outline: true }];
const occupancyForecast = [occupancy, { key: "predicted_occupancy", label: "Predicted occupancy", color: "var(--ws-series-4)", outline: true }];
const anomalySeries = [{ key: "anomaly_score", label: "Recorded score", color: "var(--ws-series-3)" }];

function DensityDistribution({ data, scope }) {
  const total = data.reduce((sum, [, count]) => sum + count, 0);
  return (
    <section className="panel investigation-distribution">
      <h2>Density breakdown</h2>
      <p className="ops-meta">{scope} · {formatMeasurement(total)} records grouped by reported density</p>
      {total > 0 ? (
        <ul>{data.map(([label, count]) => (
          <li key={label}>
            <span>{label}</span><strong>{formatMeasurement(count)}</strong>
            <meter min={0} max={total} value={count} aria-label={`${label}, ${count} of ${total} records`} />
          </li>
        ))}</ul>
      ) : <Feedback>No density records available.</Feedback>}
    </section>
  );
}

export default function AnalyticsPage({ data }) {
  const { chartData, alertDistribution, summary, intelligence, prediction, latestEvent, refreshing, fetchDashboardData } = data;
  const [sampleLimit, setSampleLimit] = useState(50);
  const [axis, setAxis] = useState("time");
  const timeline = useMemo(() => chartTimeline(chartData.slice(-sampleLimit), axis === "order"), [chartData, sampleLimit, axis]);
  const storedCount = measurement(summary?.total_events);
  const scoped = sampleLimit !== 50;
  const distribution = useMemo(() => scoped ? densityBreakdown(timeline.rows)
    : alertDistribution.map(({ density_level, count }) => [typeof density_level === "string" && density_level.trim() ? density_level : "Unavailable", count]),
  [alertDistribution, scoped, timeline]);
  const canForecast = latestEvent && prediction && (measurement(latestEvent.predicted_people) !== null || measurement(latestEvent.predicted_occupancy) !== null);
  const metric = (key, suffix) => formatMeasurement(storedCount > 0 ? intelligence?.[key] : null, suffix);

  return (
    <div className="ops-page investigation-page">
      <PageHeader page="analytics" actions={<button className="ws-button" type="button" disabled={refreshing} onClick={fetchDashboardData}>Refresh</button>}>
        Review recorded crowd activity, reported density, and saved estimates.
      </PageHeader>
      <InvestigationStatus data={data} subject="analytical records" />
      {hasInvestigationData(data) && (storedCount === 0 && !chartData.length ? <Feedback>No recorded crowd activity is available.</Feedback> : <>
        <section className="investigation-overview" aria-label="Stored event summary">
          <p className="ops-meta">Stored event summary · {formatMeasurement(storedCount)} records · all recorded sources</p>
          <div className="ops-metrics">
            <StatCard label="Mean recorded people" value={metric("average_people")} />
            <StatCard label="Mean tracked occupancy" value={metric("average_occupancy")} />
            <StatCard label="Mean zone count" value={metric("average_zone_count")} />
            <StatCard label="High or Critical density" value={metric("alert_rate", "%")} />
          </div>
          <p className="ops-meta investigation-peaks">Historical peaks · {formatMeasurement(storedCount > 0 ? summary?.peak_people : null)} people · {formatMeasurement(storedCount > 0 ? summary?.peak_occupancy : null)} tracked occupancy</p>
        </section>

        <div className="ops-row-head investigation-scope">
          <div><h2>Recorded activity</h2>
            <p className="ops-meta">Showing {timeline.rows.length} of {chartData.length} loaded chart records (up to 50). Points are saved samples. Occupancy counts tracked IDs.</p>
          </div>
          <div className="ops-actions"><label>Chart sample window
            <select value={sampleLimit} onChange={(event) => setSampleLimit(Number(event.target.value))}>
              <option value={50}>All loaded</option>
              <option value={20}>Latest 20 records</option>
              <option value={10}>Latest 10 records</option>
            </select>
          </label>
          <label>Horizontal spacing<select value={axis} onChange={(event) => setAxis(event.target.value)}>
            <option value="time">Reported time</option><option value="order">Record order</option>
          </select></label></div>
        </div>
        <div className="investigation-lead">
          <ObservationChart title="Recorded crowd trend" timeline={timeline} series={peopleSeries} unit="People per observation" lead />
          <DensityDistribution data={distribution} scope={scoped ? "Selected chart records" : "All stored events"} />
        </div>
        <div className="ops-even">
          <ObservationChart title="Tracked occupancy and peak" timeline={timeline} series={occupancySeries} unit="Tracked IDs" />
          <ObservationChart title="Anomaly scores" timeline={timeline} series={anomalySeries} unit="Rule-based index (0–100)" />
        </div>

        <section className="investigation-forecast" aria-labelledby="forecast-title">
          <h2 id="forecast-title">Recorded forecasts</h2>
          <p className="ops-meta">Estimates appear at the time they were recorded. The predictor extrapolates six history updates using mean growth, with no fixed elapsed-time horizon.</p>
          <div className="panel">
            <h3>Latest saved observation and estimates</h3>
            {canForecast ? <DetailList entries={[
              ["Reported time", latestEvent.timestamp || "Unavailable"],
              ["Observed people", formatMeasurement(prediction.current_people)],
              ["Predicted people", formatMeasurement(measurement(latestEvent.predicted_people) === null ? null : prediction.predicted_people)],
              ["Observed occupancy (tracked IDs)", formatMeasurement(prediction.current_occupancy)],
              ["Predicted occupancy (tracked IDs)", formatMeasurement(measurement(latestEvent.predicted_occupancy) === null ? null : prediction.predicted_occupancy)],
              ["Rule-based occupancy trend", typeof latestEvent.risk_trend === "string" ? prediction.risk_trend : null],
              ["Recorded service assessment", prediction.forecast_message],
            ]} /> : <Feedback>No forecast fields are available for the latest saved observation.</Feedback>}
          </div>
          <div className="ops-even">
            <ObservationChart title="People estimates and observations" timeline={timeline} series={peopleForecast} unit="People" />
            <ObservationChart title="Occupancy estimates and observations" timeline={timeline} series={occupancyForecast} unit="Tracked IDs" />
          </div>
        </section>
      </>)}
    </div>
  );
}
