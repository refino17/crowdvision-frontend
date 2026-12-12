import { useEffect, useRef, useState } from "react";

export default function TableScroll({ title, children, className = "" }) {
  const region = useRef(null);
  const [horizontal, setHorizontal] = useState(false);
  const [vertical, setVertical] = useState(false);
  useEffect(() => {
    const frame = region.current;
    const update = () => {
      setHorizontal(frame.scrollWidth > frame.clientWidth + 1);
      setVertical(frame.scrollHeight > frame.clientHeight + 1);
    };
    const observer = new ResizeObserver(update);
    observer.observe(frame);
    if (frame.firstElementChild) observer.observe(frame.firstElementChild);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      {horizontal && <p className="ws-table-hint">Scroll horizontally to view all columns.</p>}
      <div ref={region} className={`ws-table-scroll ${className}`} role="region"
        aria-label={title} tabIndex={horizontal || vertical ? 0 : undefined}>
        {children}
      </div>
    </>
  );
}
