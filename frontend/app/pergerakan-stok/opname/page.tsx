import { Suspense } from "react";
import { OpnamePage } from "@/app/components/pages/OpnamePage";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <OpnamePage />
    </Suspense>
  );
}
