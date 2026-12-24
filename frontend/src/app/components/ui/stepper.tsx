"use client";

import * as React from "react";
import { Minus, Plus } from "lucide-react";

import { Button } from "./button";

interface StepperProps extends Omit<React.ComponentProps<"input">, "onChange"> {
  value: string;
  onChange: (value: string) => void;
  unit: string | null;
  onStep: (direction: 1 | -1) => void;
  /** False at the smallest amount. */
  canStepDown: boolean;
  lessLabel: string;
  moreLabel: string;
}

/** A whole amount with minus and plus around it; any amount can be typed too. */
function Stepper({ onChange, unit, onStep, canStepDown, lessLabel, moreLabel, ...props }: StepperProps) {
  return (
    <div
      data-slot="stepper"
      className="flex h-13 items-center justify-between rounded-full border border-border-input bg-bg-field px-1 focus-within:outline-2 focus-within:outline-focus-ring has-[[aria-invalid=true]]:border-danger-text"
    >
      <Button variant="secondary" size="icon" aria-label={lessLabel} disabled={!canStepDown} onClick={() => onStep(-1)}>
        <Minus aria-hidden="true" />
      </Button>
      <span className="flex min-w-0 flex-1 items-center justify-center gap-1.5 text-body-lg font-medium">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={9}
          onChange={(event) => onChange(event.target.value)}
          className="w-20 min-w-0 border-0 bg-transparent text-right text-body-lg font-medium text-text-primary tabular-nums outline-none"
          {...props}
        />
        <span className="min-w-8 text-left text-body font-normal text-text-secondary">{unit}</span>
      </span>
      <Button variant="secondary" size="icon" aria-label={moreLabel} onClick={() => onStep(1)}>
        <Plus aria-hidden="true" />
      </Button>
    </div>
  );
}

export { Stepper };
