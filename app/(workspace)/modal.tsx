import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "./ui-icon";

export function Modal({ title, close, children, busy = false }: {
  title: string; close: () => void; children: ReactNode; busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={(event) => {
      event.preventDefault();
      if (!busy) close();
    }}>
      <div className="dialog-heading">
        <h2 id={titleId}>{title}</h2>
        <button className="icon-button" type="button" onClick={close} disabled={busy} aria-label="Fechar"><Icon name="close" /></button>
      </div>
      {children}
    </dialog>
  );
}
