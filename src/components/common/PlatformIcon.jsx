
const paths = {
  brand: "M8 3H5a2 2 0 0 0-2 2v3 M16 3h3a2 2 0 0 1 2 2v3 M21 16v3a2 2 0 0 1-2 2h-3 M8 21H5a2 2 0 0 1-2-2v-3 M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0",
  dashboard: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  monitoring: "M3 5h13v14H3z M16 10l5-3v10l-5-3",
  camera: "M3 7h4l2-3h6l2 3h4v13H3z M8 13a4 4 0 1 0 8 0a4 4 0 1 0-8 0",
  incident: "M12 3L2 21h20L12 3z M12 9v5 M12 17v1",
  activity: "M2 12h5l3-8 4 16 3-8h5",
  analytics: "M3 3v18h18 M7 15l4-5 4 3 6-7",
  events: "M8 5h13 M8 12h13 M8 19h13 M3 5h1 M3 12h1 M3 19h1",
  evidence: "M3 6h7l2 3h9v12H3z M10 14h4v4h-4z",
  reports: "M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h8",
  exports: "M12 3v12 M7 10l5 5 5-5 M3 16v5h18v-5",
  audit: "M12 2l9 4v6c0 5-5 9-9 10-4-1-9-5-9-10V6z M8 12l3 3 5-6",
  settings: "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2",
  collapse: "M3 4h18v16H3z M9 4v16 M16 8l-4 4 4 4",
  expand: "M3 4h18v16H3z M9 4v16 M12 8l4 4-4 4",
  menu: "M3 6h18 M3 12h18 M3 18h18",
  close: "M6 6l12 12 M18 6L6 18",
  home: "M3 10l9-7 9 7v11h-6v-7H9v7H3z",
  chevron: "M9 6l6 6-6 6",
  check: "M5 12l4 4L19 6",
  status: "M7 12h10 M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18",
  clock: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M12 7v5l3 2",
};

export default function PlatformIcon({
  name,
  size = 20,
  className = "",
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={paths[name] || paths.dashboard} />
    </svg>
  );
}
