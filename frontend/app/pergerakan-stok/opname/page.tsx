import { Suspense } from "react";
import { OpnamePage } from "@/app/components/pages/OpnamePage";

export const metadata = { title: "Stock opname | Ritma" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <OpnamePage />
    </Suspense>
  );
}
