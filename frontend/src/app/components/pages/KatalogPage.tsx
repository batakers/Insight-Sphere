"use client";

/**
 * Katalog (DESIGN 13): the standard shapes of Ritma on one page, drawn with the
 * real components, so a change to one of them shows here too. The rules
 * themselves are in DESIGN.md. Only while developing (`app/katalog/page.tsx`).
 */
import { useState, type ReactNode } from "react";
import { Download, Info, Package, Plus, Receipt, Upload, Wallet } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent, CardTitle } from "@/app/components/ui/card";
import { CheckField, SelectField, TextField } from "@/app/components/ui/field";
import { NativeSelect } from "@/app/components/ui/native-select";
import { SearchInput } from "@/app/components/ui/search-input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHead } from "@/app/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/app/components/ui/toggle-group";
import { Tip } from "@/app/components/ui/tooltip";
import { useTranslation } from "@/app/i18n";
import { BERANDA } from "@/app/lib/beranda-ui";
import { formatNumber, formatRupiahKpi } from "@/app/lib/format";
import { KATALOG } from "@/app/lib/katalog-ui";
import { T } from "@/app/lib/typography";
import { cn } from "@/app/lib/utils";
import { ConfirmDialog } from "../ConfirmDialog";
import { KpiCard } from "../KpiCard";
import { LIST_CARD, ListSkeleton } from "../ListCard";
import { EmptyNote, ErrorNote, Note, RefreshingBadge, SavedNote } from "../Notes";
import { PageFacts } from "../PageFacts";
import { PageHead } from "../PageHead";

const SECTIONS = ["color", "type", "button", "badge", "card", "table", "head", "state", "field", "dialog"] as const;
type SectionId = (typeof SECTIONS)[number];

const COLORS = [
  { name: "ink", className: "bg-action-ink text-on-ink" },
  { name: "lime", className: "bg-brand-lime text-on-lime" },
  { name: "pill", className: "bg-bg-muted text-text-strong" },
  { name: "panel", className: "bg-bg-panel text-text-primary" },
  { name: "danger", className: "bg-danger-bg text-danger-text" },
  { name: "warning", className: "bg-warning-bg text-warning-text" },
] as const;

const TYPES = ["pageTitle", "numberKpi", "title", "body", "small", "caption", "micro", "code"] as const;

const BUTTONS = ["default", "lime", "outline", "secondary", "ghost", "link", "danger"] as const;
const BUTTON_TEXT: Record<(typeof BUTTONS)[number], string> = {
  default: "inventaris.new",
  lime: "shell.open_kasir",
  outline: "common.export",
  secondary: "common.today",
  ghost: "common.close",
  link: "common.show_all",
  danger: "promo.stop",
};
const SIZES = ["default", "lg", "xl"] as const;

const BADGES = ["lime", "muted", "outline", "danger", "warning", "onLime", "onLimeQuiet"] as const;
const BADGE_TEXT: Record<(typeof BADGES)[number], string> = {
  lime: "promo.status.running",
  muted: "cabang.status.inactive",
  outline: "promo.status.finished",
  danger: "inventaris.state.habis",
  warning: "inventaris.state.kritis",
  onLime: "promo.status.running",
  onLimeQuiet: "promo.status.finished",
};

const ROWS = [
  { sku: "KRT-A4-70", name: "Kertas HVS A4 70 gram", stock: 128, state: "aman" },
  { sku: "TNR-85A", name: "Toner 85A", stock: 3, state: "kritis" },
  { sku: "JLD-SPR", name: "Spiral jilid 12 mm", stock: 0, state: "habis" },
] as const;
const STATE_BADGE = { aman: "muted", kritis: "warning", habis: "danger" } as const;

function Section({ id, children }: { id: SectionId; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={KATALOG.section}>
      <div>
        <h2 id={`${id}-title`} className={cn(T.title, "m-0")}>
          {t(`katalog.section.${id}`)}
        </h2>
        <p className={KATALOG.rule}>{t(`katalog.rule.${id}`)}</p>
      </div>
      {children}
    </section>
  );
}

/** One example with the way it is written in the code. */
function Example({ code, wide = false, children }: { code: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? KATALOG.wide : KATALOG.example}>
      {children}
      <code className={KATALOG.code}>{code}</code>
    </div>
  );
}

function StockTable({ tall = false }: { tall?: boolean }) {
  const { t } = useTranslation();
  const body = ROWS.map((row) => (
    <TableRow key={row.sku}>
      <TableRowHead>
        {row.name}
        {tall ? <span className="block font-mono text-caption text-text-secondary">{row.sku}</span> : null}
      </TableRowHead>
      <TableCell>
        <Badge variant={STATE_BADGE[row.state]}>{t(`inventaris.state.${row.state}`)}</Badge>
      </TableCell>
      <TableCell className="text-right tabular-nums">{formatNumber(row.stock)}</TableCell>
    </TableRow>
  ));
  const content = (
    <>
      <TableHeader>
        <TableRow>
          <TableHead>{t("inventaris.table.product")}</TableHead>
          <TableHead>{t("cabang.table.status")}</TableHead>
          <TableHead className="text-right">{t("restok.col.stock")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>{body}</TableBody>
    </>
  );
  const label = t("katalog.section.table");
  return (
    <Card className={LIST_CARD}>
      <CardContent>
        {tall ? <Table tall aria-label={label}>{content}</Table> : <Table aria-label={label}>{content}</Table>}
      </CardContent>
    </Card>
  );
}

function Fields() {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [category, setCategory] = useState("Kertas");
  const [active, setActive] = useState(true);
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState("CSV");
  const [tab, setTab] = useState("all");
  const choices = ["Kertas", "Toner"].map((value) => (
    <option key={value} value={value}>
      {value}
    </option>
  ));
  return (
    <>
      <div className={KATALOG.grid}>
        <Example wide code="TextField help">
          <TextField
            id="katalog-name"
            label={t("inventaris.form.name")}
            help={t("katalog.field.help")}
            value={name}
            onChange={setName}
          />
        </Example>
        <Example wide code="TextField error">
          <TextField
            id="katalog-sku"
            label={t("inventaris.form.sku")}
            error={t("inventaris.form.required")}
            value={sku}
            onChange={setSku}
          />
        </Example>
        <Example wide code="SelectField">
          <SelectField id="katalog-category" label={t("inventaris.form.category")} value={category} onChange={setCategory}>
            {choices}
          </SelectField>
        </Example>
        <Example wide code="CheckField">
          <CheckField label={t("cabang.status.active")} checked={active} onChange={setActive} />
        </Example>
      </div>
      <div className={KATALOG.grid}>
        <Example wide code="SearchInput">
          <SearchInput label={t("promo.search")} value={query} onChange={(event) => setQuery(event.target.value)} />
        </Example>
        <Example wide code="NativeSelect">
          <div className="flex">
            <NativeSelect
              label={t("inventaris.form.category")}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              {choices}
            </NativeSelect>
          </div>
        </Example>
        <Example wide code="ToggleGroup">
          <ToggleGroup aria-label={t("katalog.section.field")} value={format} onValueChange={setFormat}>
            <ToggleGroupItem value="CSV">CSV</ToggleGroupItem>
            <ToggleGroupItem value="XLSX">Excel</ToggleGroupItem>
          </ToggleGroup>
        </Example>
        <Example wide code="Tabs">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList value={tab} aria-label={t("katalog.section.field")}>
              <TabsTrigger value="all">{t("common.all")}</TabsTrigger>
              <TabsTrigger value="critical">{t("inventaris.state.kritis")}</TabsTrigger>
              <TabsTrigger value="out">{t("inventaris.state.habis")}</TabsTrigger>
            </TabsList>
          </Tabs>
        </Example>
      </div>
    </>
  );
}

export function KatalogPage() {
  const { t } = useTranslation();
  return (
    <div className={KATALOG.page}>
      <PageHead title={t("katalog.title")} facts={<PageFacts>{t("katalog.facts")}</PageFacts>} />
      <nav aria-label={t("katalog.title")} className={KATALOG.nav}>
        {SECTIONS.map((id) => (
          <Button key={id} asChild variant="secondary">
            <a href={`#${id}`}>{t(`katalog.section.${id}`)}</a>
          </Button>
        ))}
      </nav>

      <Section id="color">
        <div className={KATALOG.swatches}>
          {COLORS.map(({ name, className }) => (
            <Example key={name} wide code={className}>
              <span className={cn(KATALOG.swatch, className)}>{t(`katalog.color.${name}`)}</span>
            </Example>
          ))}
        </div>
      </Section>

      <Section id="type">
        {TYPES.map((name) => (
          <Example key={name} code={`T.${name}`}>
            <span className={T[name]}>{t(`katalog.type.${name}`)}</span>
          </Example>
        ))}
      </Section>

      <Section id="button">
        <div className={KATALOG.row}>
          {BUTTONS.map((variant) => (
            <Example key={variant} code={variant}>
              <Button variant={variant}>{t(BUTTON_TEXT[variant])}</Button>
            </Example>
          ))}
        </div>
        <div className={KATALOG.row}>
          {SIZES.map((size) => (
            <Example key={size} code={`size ${size}`}>
              <Button size={size}>{t("inventaris.form.save")}</Button>
            </Example>
          ))}
          <Example code="size icon">
            <Button variant="outline" size="icon" aria-label={t("common.export")}>
              <Download aria-hidden="true" />
            </Button>
          </Example>
          <Example code="busy">
            <Button size="lg" busy busyLabel={t("inventaris.form.saving")}>
              {t("inventaris.form.save")}
            </Button>
          </Example>
          <Example code="disabled">
            <Button size="lg" disabled>
              {t("inventaris.form.save")}
            </Button>
          </Example>
        </div>
      </Section>

      <Section id="badge">
        <div className={KATALOG.row}>
          {BADGES.map((variant) => (
            <Example key={variant} code={variant}>
              <span className={cn("inline-flex", variant.startsWith("onLime") && "rounded-xl bg-brand-lime p-2")}>
                <Badge variant={variant}>{t(BADGE_TEXT[variant])}</Badge>
              </span>
            </Example>
          ))}
        </div>
      </Section>

      <Section id="card">
        <div className={BERANDA.kpiGrid}>
          <KpiCard
            main
            title={t("beranda.kpi.revenue")}
            icon={Wallet}
            value={formatRupiahKpi(18_420_000)}
            sub={<Badge variant="onLime">+12%</Badge>}
          />
          <KpiCard
            title={t("beranda.kpi.transactions")}
            icon={Receipt}
            value={formatNumber(1284)}
            sub={<Badge variant="muted">+3%</Badge>}
          />
          <KpiCard
            title={t("beranda.kpi.stock")}
            icon={Package}
            iconClassName="bg-warning-bg text-warning-text"
            value={formatNumber(9)}
            valueClassName="text-warning-text"
            sub={t("beranda.kpi.stock_detail", { out: 2, critical: 7 })}
          />
        </div>
        <Card>
          <CardContent>
            <CardTitle>{t("katalog.card.title")}</CardTitle>
          </CardContent>
          <CardContent>
            <p className={KATALOG.rule}>{t("katalog.card.body")}</p>
          </CardContent>
        </Card>
      </Section>

      <Section id="table">
        <div className={KATALOG.grid}>
          <Example wide code="Table">
            <StockTable />
          </Example>
          <Example wide code="Table tall">
            <StockTable tall />
          </Example>
        </div>
      </Section>

      <Section id="head">
        <Card>
          <CardContent>
            <PageHead
              title={t("layanan.title")}
              back={{ href: "/inventaris", label: t("inventaris.title") }}
              facts={<PageFacts>{t("layanan.facts", { services: 20, categories: 5 })}</PageFacts>}
              more={[
                { label: t("common.export"), icon: Download },
                { label: t("impor.open"), icon: Upload },
              ]}
            >
              <Button>
                <Plus aria-hidden="true" />
                {t("layanan.new")}
              </Button>
            </PageHead>
          </CardContent>
        </Card>
      </Section>

      <Section id="state">
        <div className={KATALOG.grid}>
          <Example wide code="ListSkeleton">
            <Card className={LIST_CARD}>
              <ListSkeleton label={t("inventaris.loading")} />
            </Card>
          </Example>
          <div className={KATALOG.wide}>
            <Example wide code="EmptyNote">
              <Card className={LIST_CARD}>
                <EmptyNote title={t("promo.empty")} action={{ label: t("promo.new"), onClick: () => undefined }} />
              </Card>
            </Example>
            <Example wide code="EmptyNote detail">
              <Card className={LIST_CARD}>
                <EmptyNote
                  title={t("promo.no_match")}
                  detail="“spiral”"
                  action={{ label: t("common.clear_filters"), onClick: () => undefined }}
                />
              </Card>
            </Example>
          </div>
        </div>
        <Example wide code="ErrorNote onRetry">
          <ErrorNote onRetry={() => undefined}>{t("promo.load_error")}</ErrorNote>
        </Example>
        <Example wide code="ErrorNote retrying">
          <ErrorNote onRetry={() => undefined} retrying>
            {t("promo.load_error")}
          </ErrorNote>
        </Example>
        <Example wide code='Note tone="warning"'>
          <Note tone="warning">{t("katalog.state.warning")}</Note>
        </Example>
        <Example wide code='Note tone="info"'>
          <Note tone="info">{t("katalog.state.info")}</Note>
        </Example>
        <div className={KATALOG.row}>
          <Example code="SavedNote">
            <SavedNote>{t("layanan.saved")}</SavedNote>
          </Example>
          <Example code="RefreshingBadge">
            <RefreshingBadge />
          </Example>
        </div>
      </Section>

      <Section id="field">
        <Fields />
      </Section>

      <Section id="dialog">
        <div className={KATALOG.row}>
          <Example code="ConfirmDialog danger">
            <ConfirmDialog
              title={t("promo.stop_title", { name: "Diskon Jilid" })}
              description={t("promo.stop_confirm")}
              confirmLabel={t("promo.stop")}
              cancelLabel={t("promo.form.cancel")}
              danger
              onConfirm={async () => undefined}
              fallbackId="dialog-title"
            >
              <Button variant="outline" className="text-danger-text">
                {t("promo.stop")}
              </Button>
            </ConfirmDialog>
          </Example>
          <Example code="Tip">
            <Tip text={t("katalog.dialog.tip")}>
              <Button variant="outline" size="icon" aria-label={t("katalog.dialog.tip")}>
                <Info aria-hidden="true" />
              </Button>
            </Tip>
          </Example>
        </div>
      </Section>
    </div>
  );
}
