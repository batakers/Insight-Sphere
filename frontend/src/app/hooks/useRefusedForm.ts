"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * A form that was not sent because something is missing: call `refuse` after
 * showing the errors, and the first wrong field gets the focus. A screen reader
 * then reads the field with its note, and the page scrolls to it.
 */
export function useRefusedForm() {
  const formRef = useRef<HTMLFormElement>(null);
  // Counts, so that the second refusal moves the focus too.
  const [refused, setRefused] = useState(0);
  useEffect(() => {
    if (refused > 0) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [refused]);
  const refuse = useCallback(() => setRefused((count) => count + 1), []);
  return { formRef, refuse };
}
