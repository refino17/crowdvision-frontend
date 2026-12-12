import SectionHead from "../common/SectionHead";
import TableScroll from "./TableScroll";

export default function TablePanel({ kicker, title, onRefresh, refreshing, feedback, children, className = "" }) {
  return (
    <section className={`panel ${className}`}>
      <SectionHead kicker={kicker} title={title} action={onRefresh ? (
        <button className="ws-button" type="button" disabled={refreshing} onClick={onRefresh}>
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      ) : null} />
      {feedback}
      {children && <TableScroll title={title}>{children}</TableScroll>}
    </section>
  );
}
