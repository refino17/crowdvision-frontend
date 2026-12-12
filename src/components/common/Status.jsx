import PlatformIcon from "./PlatformIcon";

const glyphs = { success: "check", critical: "incident", warning: "incident", info: "clock", neutral: "status" };

export default function Status({ label, tone = "neutral" }) {
  return (
    <span className="ws-status" data-tone={tone}>
      <PlatformIcon name={glyphs[tone] ?? glyphs.neutral} size={14} />
      {label}
    </span>
  );
}
