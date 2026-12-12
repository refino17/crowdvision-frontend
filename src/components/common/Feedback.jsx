export default function Feedback({ children, tone = "neutral" }) {
  return <p className="ws-feedback" data-tone={tone}>{children}</p>;
}
