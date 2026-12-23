import type { Metadata } from "next";
import { DigitalReceiptPage } from "@/app/components/struk/DigitalReceiptPage";

/** Struk digital untuk pembeli, tanpa login (SPEC 4.9). Tautannya rahasia, jadi tidak diindeks dan tidak diteruskan. */
export const metadata: Metadata = {
  title: "Struk",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <DigitalReceiptPage code={code} />;
}
