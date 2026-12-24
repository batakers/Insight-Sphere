"use client";

import { useEffect } from "react";
import { animate, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import * as m from "motion/react-m";
import { EASE_OUT, MOTION_MS } from "@/app/lib/motion";

interface CountUpProps {
  value: number;
  format: (value: number) => string;
  /** Milliseconds before the first count, so it starts when its card has appeared. */
  delay?: number;
}

/** A number that counts up from 0, and later from the old number to the new one. Screen readers get only the real value. */
export function CountUp({ value, format, delay = 0 }: CountUpProps) {
  const calm = useReducedMotion();
  const number = useMotionValue(calm ? value : 0);
  const text = useTransform(number, (now: number) => format(now === value ? value : Math.round(now)));

  useEffect(() => {
    if (calm) {
      number.set(value);
      return;
    }
    const first = number.get() === 0;
    const run = animate(number, value, {
      duration: MOTION_MS.count / 1000,
      delay: first ? delay / 1000 : 0,
      ease: EASE_OUT,
    });
    return () => run.stop();
  }, [calm, delay, number, value]);

  return (
    <>
      <span className="sr-only">{format(value)}</span>
      <m.span aria-hidden="true">{text}</m.span>
    </>
  );
}
