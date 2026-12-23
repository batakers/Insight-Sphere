"use client";

import { useCallback, useEffect, useReducer, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/app/context/AuthContext";
import type { DemoRole } from "@/app/lib/demo-account";
import {
  INITIAL_SIGN_IN_STATE,
  classifyCredentialsError,
  classifyTwoFactorError,
  secondsLeft,
  signInReducer,
} from "@/app/lib/sign-in";

/**
 * Alur masuk Ritma (R3): username + PIN, lalu kode 2FA kalau akunnya
 * mengaktifkan 2FA. Aturan langkahnya ada di `signInReducer` (sign-in.ts).
 *
 * - Setelah PIN benar untuk akun ber-2FA, challenge berlaku 5 menit. Sisa
 *   waktunya dihitung tiap detik; saat habis, layar kembali ke langkah PIN
 *   dengan pesan "waktu habis".
 * - Sukses hanya setelah server memasang cookie sesi, lalu pindah ke Beranda.
 */
export function useSignIn() {
  const { login, loginDemo, verifyTwoFactor } = useAuth();
  const router = useRouter();
  const [state, dispatch] = useReducer(signInReducer, INITIAL_SIGN_IN_STATE);
  const [now, setNow] = useState(() => Date.now());

  const deadline = state.step === "code" ? state.expiresAt : null;

  useEffect(() => {
    if (deadline === null) return;
    const id = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= deadline) dispatch({ type: "challengeExpired" });
    }, 1000);
    return () => window.clearInterval(id);
  }, [deadline]);

  const finish = useCallback(() => {
    dispatch({ type: "signedIn" });
    router.replace("/");
  }, [router]);

  const submitCredentials = useCallback(
    async (username: string, pin: string) => {
      dispatch({ type: "credentialsSubmitted" });
      const result = await login(username, pin);
      if (result.kind === "success") {
        finish();
      } else if (result.kind === "requires_2fa") {
        const issuedAt = Date.now();
        setNow(issuedAt);
        dispatch({ type: "challengeIssued", username, challengeToken: result.challengeToken, now: issuedAt });
      } else {
        dispatch({ type: "credentialsRejected", error: classifyCredentialsError(result.status) });
      }
    },
    [finish, login],
  );

  const submitDemo = useCallback(
    async (role: DemoRole) => {
      dispatch({ type: "credentialsSubmitted" });
      const result = await loginDemo(role);
      if (result.kind === "failed") dispatch({ type: "credentialsRejected", error: classifyCredentialsError(result.status) });
      else finish();
    },
    [finish, loginDemo],
  );

  const submitCode = useCallback(
    async (code: string) => {
      if (state.step !== "code" || state.submitting) return;
      if (Date.now() >= state.expiresAt) {
        dispatch({ type: "challengeExpired" });
        return;
      }
      dispatch({ type: "codeSubmitted" });
      const result = await verifyTwoFactor(state.challengeToken, code);
      if (result.kind === "success") {
        finish();
      } else {
        dispatch({ type: "codeRejected", error: classifyTwoFactorError(result.status, result.detail) });
      }
    },
    [finish, state, verifyTwoFactor],
  );

  const toggleCodeMode = useCallback(() => dispatch({ type: "codeModeToggled" }), []);
  const switchAccount = useCallback(() => dispatch({ type: "switchAccount" }), []);

  return {
    state,
    secondsLeft: deadline === null ? 0 : secondsLeft(deadline, now),
    submitCredentials,
    submitDemo,
    submitCode,
    toggleCodeMode,
    switchAccount,
  };
}
