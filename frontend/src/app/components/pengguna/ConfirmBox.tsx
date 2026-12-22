"use client";

import { useEffect, useId, useRef } from "react";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import { cn } from "@/app/lib/utils";

interface ConfirmBoxProps {
  question: string;
  confirmLabel: string;
  cancelLabel: string;
  disabled: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * "Yakin?" in place of the panel's buttons. It is taller than what it
 * replaces, so in the phone sheet it scrolls itself into view; the button that
 * opened it is gone, so it also takes the focus.
 */
export function ConfirmBox({ question, confirmLabel, cancelLabel, disabled, onConfirm, onCancel }: ConfirmBoxProps) {
  const questionId = useId();
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    boxRef.current?.scrollIntoView({ block: "nearest" });
    boxRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div ref={boxRef} role="group" tabIndex={-1} aria-labelledby={questionId} className={cn(PENGGUNA.confirm, "outline-none")}>
      <p id={questionId} className="m-0">
        {question}
      </p>
      <div className={PENGGUNA.confirmActions}>
        <button type="button" disabled={disabled} onClick={onConfirm} className={PENGGUNA.dangerButton}>
          {confirmLabel}
        </button>
        <button type="button" disabled={disabled} onClick={onCancel} className={PENGGUNA.actionButton}>
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
