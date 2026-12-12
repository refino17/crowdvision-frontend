import { useEffect, useRef } from "react";

export default function OperationDialog({ label, className = "", onDismiss, returnFocus, children }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    const opener = returnFocus ?? document.activeElement;
    element.showModal();
    element.querySelector("[data-dialog-focus]")?.focus();
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [returnFocus]);

  return (
    <dialog ref={dialog} className={`ops-dialog ${className}`} aria-label={label}
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onDismiss(); }}>
      <div className="ops-dialog-body">{children}</div>
    </dialog>
  );
}
