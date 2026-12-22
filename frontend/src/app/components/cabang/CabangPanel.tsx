"use client";

import { useId, useState } from "react";
import { Dialog } from "radix-ui";
import { useTranslation } from "@/app/i18n";
import { CABANG } from "@/app/lib/cabang-ui";
import { MODAL } from "@/app/lib/containers";
import { Z } from "@/app/lib/elevation";
import { cn } from "@/app/lib/utils";
import { CabangDetail, type CabangDetailProps } from "./CabangDetail";

/** `key` starts a fresh form for every opening. */
export type CabangPanelView = Pick<CabangDetailProps, "branch" | "blank" | "justCreated"> & { key: string };

type CabangPanelProps = Pick<CabangDetailProps, "server" | "staffHref" | "onClose" | "onCreated"> & {
  view: CabangPanelView | null;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
};

export function CabangPanel({ view, docked, ...content }: CabangPanelProps) {
  const { t } = useTranslation();
  const titleId = useId();
  // Keep the last content while the sheet fades out, so it never flashes empty.
  const [lastView, setLastView] = useState(view);
  if (view && view !== lastView) setLastView(view);
  const shown = view ?? lastView;

  const detail = (current: CabangPanelView, inDialog: boolean) => {
    const { key, ...rest } = current;
    return (
      <div key={key} className={CABANG.panelScroll}>
        <CabangDetail {...rest} {...content} inDialog={inDialog} titleId={titleId} />
      </div>
    );
  };

  if (docked) {
    return view ? (
      <aside aria-labelledby={titleId} className={CABANG.aside}>
        {detail(view, false)}
      </aside>
    ) : null;
  }

  return (
    <Dialog.Root
      open={view != null}
      onOpenChange={(open) => {
        if (!open) content.onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, CABANG.overlay)} />
        <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, CABANG.sheet, MODAL.maxHeight.md)}>
          {shown ? detail(shown, true) : <Dialog.Title className="sr-only">{t("cabang.title")}</Dialog.Title>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
