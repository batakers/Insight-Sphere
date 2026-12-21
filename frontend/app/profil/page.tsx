import { ProfilPage } from "@/app/components/pages/ProfilPage";

export const metadata = {
  title: "Profil | Ritma",
  description: "Data diri, PIN, verifikasi 2 langkah, dan riwayat masuk.",
};

/** Profil (R9): its own page for every signed-in role, no longer a redirect to Pengaturan. */
export default function Page() {
  return <ProfilPage />;
}
