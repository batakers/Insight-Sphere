"use client";

import { useId, useState } from "react";
import { RevealGroup } from "@/app/components/motion/Reveal";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";
import { SelectField } from "@/app/components/ui/field";
import { Label } from "@/app/components/ui/label";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import type { StockMatrixResponse } from "@/app/lib/inventory-client";
import { OPNAME } from "@/app/lib/opname-ui";
import { buildSheet, sheetCategories, type CountScope } from "@/app/lib/opname-view";
import { ErrorNote } from "../Notes";

interface OpnameSetupProps {
  matrix: StockMatrixResponse;
  /** Own branch of a stock manager, or the branch chosen in the sidebar. */
  initialStore: number | null;
  /** Opened from one item in Inventaris. */
  productId: string | null;
  starting: boolean;
  failed: boolean;
  onStart: (storeNbr: number, scope: CountScope) => void;
}

/** Which branch and which items go on the sheet. */
export function OpnameSetup({ matrix, initialStore, productId, starting, failed, onStart }: OpnameSetupProps) {
  const { t } = useTranslation();
  const id = useId();
  const single = matrix.branches.length === 1 ? matrix.branches[0] : null;
  const product = matrix.products.find((entry) => entry.product_id === productId) ?? null;
  // An item sold at one branch can only be counted there.
  const [picked, setPicked] = useState(product?.stocks.length === 1 ? product.stocks[0].store_nbr : initialStore);
  const storeNbr = single?.store_nbr ?? matrix.branches.find((branch) => branch.store_nbr === picked)?.store_nbr ?? null;
  const [scope, setScope] = useState<CountScope>(
    product ? { kind: "product", productId: product.product_id } : { kind: "all" },
  );

  const categories = storeNbr == null ? [] : sheetCategories(matrix, storeNbr);
  const items = storeNbr == null ? 0 : buildSheet(matrix, storeNbr, scope).length;
  const allItems = storeNbr == null ? 0 : buildSheet(matrix, storeNbr, { kind: "all" }).length;
  // The browser needs one text per option; a category can never be mistaken for the other two.
  const value = scope.kind === "category" ? `category:${scope.category}` : scope.kind;

  return (
    <RevealGroup>
      <Card>
        <CardContent>
          <form
            className={OPNAME.setup}
            onSubmit={(event) => {
              event.preventDefault();
              if (storeNbr != null && items > 0 && !starting) onStart(storeNbr, scope);
            }}
          >
            <p className={OPNAME.help}>{t("opname.setup.help")}</p>
            <div>
              {single ? (
                <>
                  <Label>{t("gerak.form.branch")}</Label>
                  <p className={`${OPNAME.readonly} m-0`}>{single.name}</p>
                </>
              ) : (
                <SelectField
                  id={`${id}-branch`}
                  label={t("gerak.form.branch")}
                  value={storeNbr == null ? "" : String(storeNbr)}
                  onChange={(next) => {
                    setPicked(next ? Number(next) : null);
                    // The next branch may not have this category.
                    if (scope.kind === "category") setScope({ kind: "all" });
                  }}
                >
                  <option value="">{t("gerak.form.choose_branch")}</option>
                  {matrix.branches.map((branch) => (
                    <option key={branch.store_nbr} value={String(branch.store_nbr)}>
                      {branch.name}
                    </option>
                  ))}
                </SelectField>
              )}
            </div>

            {storeNbr != null ? (
              <SelectField
                id={`${id}-scope`}
                label={t("opname.setup.scope")}
                error={items === 0 ? t("gerak.error.no_stock_row") : null}
                value={value}
                onChange={(next) => {
                  if (next === "product" && product) setScope({ kind: "product", productId: product.product_id });
                  else if (next === "all") setScope({ kind: "all" });
                  else setScope({ kind: "category", category: next.slice("category:".length) });
                }}
              >
                {product ? <option value="product">{product.name}</option> : null}
                <option value="all">
                  {t("opname.setup.option", { name: t("opname.scope.all"), count: formatNumber(allItems) })}
                </option>
                {categories.map((category) => (
                  <option key={category.name} value={`category:${category.name}`}>
                    {t("opname.setup.option", { name: category.name, count: formatNumber(category.items) })}
                  </option>
                ))}
              </SelectField>
            ) : null}

            {failed ? (
              <ErrorNote>{t("gerak.form.stock_error")}</ErrorNote>
            ) : null}
            <Button type="submit" size="lg" disabled={starting || items === 0}>
              {starting ? t("opname.setup.starting") : t("opname.setup.start")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </RevealGroup>
  );
}
