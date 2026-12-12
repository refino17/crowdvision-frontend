import Feedback from "../common/Feedback";

export default function ChartFrame({ title, detail, data, children, empty = "No chart records available." }) {
  return (
    <section className="panel chart-panel" aria-label={title}>
      <h2>{title}</h2>
      {detail && <p className="ws-chart-meta">{detail}</p>}
      {data.length ? children : <Feedback>{empty}</Feedback>}
    </section>
  );
}
