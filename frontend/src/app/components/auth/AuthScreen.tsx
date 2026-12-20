"use client";

import type { ReactNode } from "react";
import { LoginControls } from "@/app/components/LoginControls";
import { RitmaLogo } from "@/app/components/RitmaLogo";
import { AUTH } from "@/app/lib/auth-screen";
import { cn } from "@/app/lib/utils";

interface AuthScreenProps {
  /** Large line in the brand panel, one per screen (board copy). */
  tagline: string;
  children: ReactNode;
}

/**
 * Kerangka layar publik Ritma (R3): panel merek arang di kiri dengan logo,
 * simbol "ri" besar, dan satu kalimat; formulir di kanan. Di bawah 1024 px
 * panel mengecil dan pindah ke atas formulir, tanpa simbol besar.
 *
 * Nama toko dan jumlah cabang dari papan belum tampil: belum ada API publik
 * untuk pengaturan toko (SPEC 7, Grup Pengaturan).
 */
export function AuthScreen({ tagline, children }: AuthScreenProps) {
  return (
    <div className={AUTH.root}>
      {/* `dark` scope: cream logo with a lime ball, light text, lime focus ring. */}
      <div className={cn("dark", AUTH.brand)}>
        <div className={AUTH.brandTop}>
          <RitmaLogo label="Ritma" className={AUTH.brandLogo} />
          <LoginControls />
        </div>
        <RitmaLogo
          variant="symbol"
          tight
          letterClassName={AUTH.brandSymbolLetters}
          className={AUTH.brandSymbol}
        />
        <p className={AUTH.tagline}>{tagline}</p>
      </div>

      <main id="main-content" className={AUTH.main}>
        <div className={AUTH.column}>{children}</div>
      </main>
    </div>
  );
}
