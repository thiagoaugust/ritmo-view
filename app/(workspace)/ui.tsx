import { useId, useRef, type MouseEvent, type ReactNode } from "react";
import { Icon } from "./ui-icon";

export function ActionMenu({ label, disabled, children }: { label: string; disabled: boolean; children: ReactNode }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);

  function choose(event: MouseEvent<HTMLDivElement>) {
    const button = (event.target as HTMLElement).closest("button");
    if (!button || button.disabled) return;
    event.currentTarget.hidePopover();
    trigger.current?.focus();
  }

  return <div className="row-actions">
    <button ref={trigger} className="icon-button" type="button" aria-label={label} title={label}
      disabled={disabled} popoverTarget={id}><Icon name="ellipsis" /></button>
    <div className="action-menu" id={id} popover="auto" role="group" aria-label={label} onClickCapture={choose}>{children}</div>
  </div>;
}

export function ProgressBar({ value, total, label }: { value: number; total: number; label: string }) {
  return <progress className="progress-bar" max={Math.max(total, 1)} value={value} aria-label={label} aria-valuetext={`${value} de ${total}`} />;
}

export function Loading({ children }: { children: ReactNode }) {
  return <div className="loading" role="status"><span className="loading-lines" aria-hidden="true" />{children}</div>;
}
