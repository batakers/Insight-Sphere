"use client";

import { DockedPanel } from "../DockedPanel";
import { CabangDetail, type CabangDetailProps } from "./CabangDetail";

/** `key` starts a fresh form for every opening. */
export type CabangPanelView = Pick<CabangDetailProps, "branch" | "blank" | "justCreated"> & { key: string };

type CabangPanelProps = Pick<CabangDetailProps, "server" | "staffHref" | "onClose" | "onCreated"> & {
  view: CabangPanelView | null;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
};

export function CabangPanel({ view, docked, ...content }: CabangPanelProps) {
  return (
    <DockedPanel open={view != null} docked={docked} onClose={content.onClose}>
      {(frame) => {
        if (!view) return null;
        const { key, ...branch } = view;
        return <CabangDetail key={key} {...branch} {...content} {...frame} />;
      }}
    </DockedPanel>
  );
}
