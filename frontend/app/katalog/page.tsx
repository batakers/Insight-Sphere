import { notFound } from "next/navigation";
import { KatalogPage } from "@/app/components/pages/KatalogPage";

export const metadata = { title: "Katalog | Ritma" };

/** Only while developing: in a store it would be one more page to explain. */
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <KatalogPage />;
}
