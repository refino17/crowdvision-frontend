export default function DetailList({ entries }) {
  return (
    <dl className="ops-details">
      {entries.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value ?? "Unavailable"}</dd></div>
      ))}
    </dl>
  );
}
