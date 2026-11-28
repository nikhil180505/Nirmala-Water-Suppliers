"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/services/apiClient";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { roleHome } from "@/lib/roleHome";
import { useLocale } from "@/i18n/LocaleProvider";
import { PasswordRecoveryModal } from "./PasswordRecoveryModal";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login } = useAuth();
  const { t } = useLocale();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const user = await login({ identifier, password });
      router.push(roleHome(user.role, searchParams.get("redirect")));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Invalid phone number or password.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="auth-stage min-h-[calc(100vh-64px)] grid grid-cols-1 lg:grid-cols-12 bg-slate-50">
      {/* Left Visual Branding Aside */}
      <aside className="hidden lg:col-span-5 lg:flex bg-gradient-to-br from-[#070E1B] via-[#0B1528] to-[#0F1C36] text-white p-8 sm:p-12 flex-col justify-between relative overflow-hidden">
        <div className="relative z-10">
          <Link href="/" className="inline-flex items-center gap-2.5 mb-10">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-sky-400 via-primary-500 to-blue-700 shadow-md">
              <svg viewBox="0 0 24 24" className="h-5 w-5 fill-white" aria-hidden="true">
                <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
              </svg>
            </span>
            <span className="font-display text-lg font-extrabold text-white">
              Nirmala Water Supplier
            </span>
          </Link>

          <span className="text-xs font-bold uppercase tracking-wider text-sky-400 block mb-2">
            {t("Secure Platform Access")}
          </span>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white leading-tight">
            {t("Clean Water Logistics at Your Fingertips.")}
          </h2>
          <p className="mt-4 text-sm text-slate-300 leading-relaxed max-w-sm">
            {t("Sign in to track ongoing tanker deliveries, manage fleet operations, or schedule bulk water supply.")}
          </p>
        </div>

        {/* Floating tanker hero graphic in aside */}
        <div className="relative my-8 aspect-[16/10] w-full rounded-2xl overflow-hidden border border-white/10 bg-black/30 p-2 shadow-xl">
          <Image
            src="/tanker-hero.svg"
            alt="Nirmala Water Supplier logistics"
            fill
            className="object-contain p-2"
          />
        </div>

        <div className="relative z-10 border-t border-white/10 pt-4 flex items-center justify-between text-xs text-slate-400">
          <span>Encrypted Session</span>
          <span className="text-sky-400 font-semibold">2026 Production API</span>
        </div>
      </aside>

      {/* Right Form Panel */}
      <div id="credentials" className="lg:col-span-7 flex items-center justify-center p-4 sm:p-12 scroll-mt-4">
        <div className="w-full max-w-md space-y-6">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-primary-600 block">
              Welcome back
            </span>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-ink">
              {t("Sign In to Nirmala Water Supplier")}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {t("Enter your registered phone number or email and account password.")}
            </p>
          </div>

          <Card className="p-6 sm:p-8 rounded-2xl border border-slate-200 bg-white shadow-sm">
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label={t("Phone Number or Email")}
                type="text"
                autoComplete="username"
                required
                placeholder={t("e.g. +91 98765 43210 or name@example.com")}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
              <Input
                label={t("Password")}
                type="password"
                autoComplete="current-password"
                required
                placeholder={t("Enter your password")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />

              <div className="-mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setShowRecoveryModal(true);
                  }}
                  className="min-h-[44px] rounded text-sm font-semibold text-primary-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                >
                  {t("Forgot password?")}
                </button>
              </div>

              {successMessage && (
                <div role="status" className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800">
                  {successMessage}
                </div>
              )}

              {error && (
                <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <Button type="submit" size="lg" isLoading={isSubmitting} className="w-full mt-2">
                {t("Sign In")} →
              </Button>
            </form>
          </Card>

          <p className="text-center text-xs text-slate-500">
            {t("Don't have an account yet?")} {" "}
            <Link href="/register#credentials" className="font-bold text-primary-600 hover:underline">
              {t("Create an account")}
            </Link>
          </p>
        </div>
      </div>

      <PasswordRecoveryModal
        isOpen={showRecoveryModal}
        onClose={() => setShowRecoveryModal(false)}
        initialPhone={identifier}
        onSuccess={(recoveredPhone) => {
          setIdentifier(recoveredPhone);
          setPassword("");
          setSuccessMessage("Password reset successfully! Please sign in with your new password.");
        }}
      />
    </div>
  );
}
