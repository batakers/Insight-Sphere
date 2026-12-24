"use client";

/**
 * A page puts itself together (DESIGN 8, from the owner's reference video):
 * the title comes in word by word out of a blur, empty cards rise one after
 * another, and then their content turns sharp.
 *
 * `RevealGroup` starts the sequence once, when it mounts. What appears later in
 * the same group (another filter, tab, or page) is simply there, so daily work
 * never waits for an animation. Reduced motion turns all of it off.
 */
import { createContext, useContext, useState, type ComponentProps, type ReactNode } from "react";
import { useReducedMotion, type Variants } from "motion/react";
import * as m from "motion/react-m";
import { EASE_OUT, MOTION_MS, staggerMs } from "@/app/lib/motion";
import { cn } from "@/app/lib/utils";

const sec = (ms: number) => ms / 1000;
const sharp = { filter: "none" };

const GROUP: Variants = {
  hidden: {},
  shown: { transition: { delayChildren: (index: number, count: number) => sec(staggerMs(index, count)) } },
};
const WORD: Variants = {
  hidden: { opacity: 0, y: 16, filter: "blur(12px)" },
  shown: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: sec(MOTION_MS.reveal), ease: EASE_OUT },
    transitionEnd: sharp,
  },
};
const CARD: Variants = {
  hidden: { opacity: 0, y: 30, scale: 0.97 },
  shown: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: sec(MOTION_MS.reveal),
      ease: EASE_OUT,
      delayChildren: (index: number, count: number) => sec(MOTION_MS.base + staggerMs(index, count)),
    },
  },
};
const ITEM: Variants = {
  hidden: { opacity: 0, y: 9, filter: "blur(8px)" },
  shown: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: sec(MOTION_MS.reveal), ease: EASE_OUT },
    transitionEnd: sharp,
  },
};
const FILL: Variants = {
  hidden: { clipPath: "circle(0% at 0% 0%)" },
  shown: { clipPath: "circle(150% at 0% 0%)", transition: { duration: sec(MOTION_MS.count), ease: [0.5, 0, 0.2, 1] } },
};

const BAR: Variants = {
  hidden: { scaleX: 0 },
  shown: { scaleX: 1, transition: { duration: sec(MOTION_MS.count), ease: EASE_OUT } },
};

/** True once the group has finished: later content skips the entrance. */
const Settled = createContext(true);
const useEntrance = () => (useContext(Settled) ? { initial: false as const } : {});

/** Groups that have already played since the app was opened. */
const played = new Set<string>();

function useGroup(once?: string) {
  const calm = useReducedMotion();
  const [settled, setSettled] = useState(() => once !== undefined && played.has(once));
  return {
    settled: settled || Boolean(calm),
    group: {
      variants: GROUP,
      initial: calm || settled ? (false as const) : "hidden",
      animate: "shown",
      onAnimationComplete: () => {
        setSettled(true);
        if (once) played.add(once);
      },
    },
  };
}

type RevealGroupProps = Omit<ComponentProps<typeof m.div>, "children"> & {
  children: ReactNode;
  /** A name: the group plays once after the app is opened, not again when it mounts later (sidebar, top bar). */
  once?: string;
};

export function RevealGroup({ children, once, ...props }: RevealGroupProps) {
  const { settled, group } = useGroup(once);
  return (
    <m.div {...group} {...props}>
      <Settled.Provider value={settled}>{children}</Settled.Provider>
    </m.div>
  );
}

type RevealTitleProps = Omit<ComponentProps<typeof m.h1>, "children"> & {
  text: string;
  /** Last words in the display color: the name in the greeting on Beranda. */
  accent?: string;
};

/** Page title, word by word. */
export function RevealTitle({ text, accent, ...props }: RevealTitleProps) {
  const { group } = useGroup();
  const words = text.split(" ");
  const accented = accent ? accent.split(" ") : [];
  return (
    <m.h1 {...group} {...props}>
      {[...words, ...accented].flatMap((word, index) => [
        index > 0 ? " " : null,
        <m.span
          key={`${index}-${word}`}
          variants={WORD}
          className={cn("inline-block", index >= words.length && "text-text-display")}
        >
          {word}
        </m.span>,
      ])}
    </m.h1>
  );
}

/** A card that rises empty; its `RevealItem`s follow. */
export function RevealCard(props: ComponentProps<typeof m.section>) {
  return <m.section variants={CARD} {...useEntrance()} {...props} />;
}

/** Content that turns sharp out of a blur. */
export function RevealItem(props: ComponentProps<typeof m.div>) {
  return <m.div variants={ITEM} {...useEntrance()} {...props} />;
}

/** The same, for a row of a list. */
export function RevealRow(props: ComponentProps<typeof m.li>) {
  return <m.li variants={ITEM} {...useEntrance()} {...props} />;
}

/** A share bar that grows from its left edge. */
export function RevealBar({ className, ...props }: ComponentProps<typeof m.span>) {
  return <m.span variants={BAR} {...useEntrance()} className={cn("block origin-left", className)} {...props} />;
}

/** Lime that spreads over the main card from its top left corner. Sits behind the content. */
export function RevealFill() {
  return (
    <m.span
      aria-hidden="true"
      variants={FILL}
      {...useEntrance()}
      className="pointer-events-none absolute -inset-px rounded-[inherit] bg-brand-lime"
    />
  );
}
