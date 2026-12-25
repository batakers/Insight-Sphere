"use client";

import type { ReactNode, Ref } from "react";
import Link from "next/link";
import { ArrowLeft, Ellipsis, type LucideIcon } from "lucide-react";
import { RevealTitle } from "@/app/components/motion/Reveal";
import { Button } from "@/app/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/app/components/ui/dropdown-menu";
import { Skeleton } from "@/app/components/ui/skeleton";
import { useTranslation } from "@/app/i18n";
import { useBreakpoint } from "@/app/lib/responsive";
import { T } from "@/app/lib/typography";
import { cn } from "@/app/lib/utils";

/** A button of the page that is not its main one: it opens a page (`href`) or does something. */
export interface HeadAction {
  label: string;
  icon: LucideIcon;
  href?: string;
  onSelect?: () => void;
  disabled?: boolean;
}

interface PageHeadProps {
  /** null while it is not known yet: the greeting on Beranda. */
  title: string | null;
  /** The name in a greeting. A greeting is smaller, so the numbers below it stay the largest. */
  accent?: string;
  /** For a page that moves the focus to its title. */
  titleRef?: Ref<HTMLHeadingElement>;
  /** The page this one belongs to, for a page that is not in the menu. */
  back?: { href: string; label: string };
  /** The line under the title: `PageFacts`. */
  facts?: ReactNode;
  /** State of the data: sample data, refreshing. */
  marks?: ReactNode;
  /** Outline buttons. On phones two or more, or one beside the main button, share a menu. */
  more?: HeadAction[];
  /** The one charcoal button: what people come to this page to do. */
  children?: ReactNode;
}

/**
 * Head of a page (DESIGN 3): title and buttons on one line, the facts below.
 * On phones the other actions go behind "…", so the content starts higher.
 */
export function PageHead({ title, accent, titleRef, back, facts, marks, more = [], children }: PageHeadProps) {
  const { t } = useTranslation();
  const wide = useBreakpoint("md");
  const inMenu = !wide && (more.length > 1 || (more.length === 1 && Boolean(children)));

  return (
    <div>
      {back ? (
        <Button asChild variant="ghost" className="-ml-2 px-2 text-body font-normal pointer-fine:min-h-8">
          <Link href={back.href} aria-label={t("page.back", { page: back.label })}>
            <ArrowLeft aria-hidden="true" />
            {back.label}
          </Link>
        </Button>
      ) : null}

      <div className="grid grid-cols-[minmax(min-content,1fr)_minmax(0,auto)] grid-rows-[minmax(2.75rem,auto)] items-center gap-x-3 md:grid-rows-none">
        {title === null ? (
          <Skeleton aria-hidden="true" className="h-7 w-64 max-w-full" />
        ) : (
          <RevealTitle
            ref={titleRef}
            tabIndex={titleRef ? -1 : undefined}
            text={title}
            accent={accent}
            className={cn(T.pageTitle, "m-0 outline-none", accent !== undefined && "md:text-number-kpi md:leading-[1.1]")}
          />
        )}

        <div className="col-span-2 row-start-2 min-w-0 md:col-span-1">
          {facts}
          {wide || !marks ? null : <div className="mt-2 flex flex-wrap gap-2">{marks}</div>}
        </div>

        <div className="col-start-2 row-start-1 flex flex-wrap items-center justify-end gap-2 md:row-span-2 md:self-end">
          {wide ? marks : null}
          {inMenu ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label={t("page.more")}>
                  <Ellipsis aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {more.map(({ label, icon: Icon, href, onSelect, disabled }, index) =>
                  href ? (
                    <DropdownMenuItem key={index} asChild>
                      <Link href={href}>
                        <Icon aria-hidden="true" />
                        {label}
                      </Link>
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem key={index} disabled={disabled} onSelect={onSelect}>
                      <Icon aria-hidden="true" />
                      {label}
                    </DropdownMenuItem>
                  ),
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            more.map(({ label, icon: Icon, href, onSelect, disabled }, index) =>
              href ? (
                <Button key={index} asChild variant="outline">
                  <Link href={href}>
                    <Icon aria-hidden="true" />
                    {label}
                  </Link>
                </Button>
              ) : (
                <Button key={index} variant="outline" disabled={disabled} onClick={onSelect}>
                  <Icon aria-hidden="true" />
                  {label}
                </Button>
              ),
            )
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
