"use client";

import type { ReactNode } from "react";
import { domAnimation, LazyMotion } from "motion/react";

/** Loads only the animation part of Motion; `strict` keeps the full `motion.*` components out of the bundle. */
export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      {children}
    </LazyMotion>
  );
}
