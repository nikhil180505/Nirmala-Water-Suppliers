"use client";

import { useState, useEffect, useRef, type FormEvent } from "react";
import { authService } from "@/services/authService";
import { ApiError } from "@/services/apiClient";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useLocale } from "@/i18n/LocaleProvider";

interface PasswordRecoveryModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPhone?: string;
  onSuccess: (phone: string) => void;
}

export function PasswordRecoveryModal({
  isOpen,
  onClose,
  initialPhone = "",
  onSuccess,
}: PasswordRecoveryModalProps) {
  const { t } = useLocale();

  const [step, setStep] = useState<"PHONE" | "OTP">("PHONE");
  const [phone, setPhone] = useState(initialPhone);
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [providerConfigured, setProviderConfigured] = useState<boolean | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPhone(initialPhone);
    setOtp("");
    setNewPassword("");
    setConfirmPassword("");
    setError(null);
    setStep("PHONE");
    setLoadingStatus(true);

    authService
      .getRecoveryStatus()
      .then((res) => {
        setProviderConfigured(res.configured);
      })
      .catch(() => {
        setProviderConfigured(false);
      })
      .finally(() => {
        setLoadingStatus(false);
      });
  }, [isOpen, initialPhone]);

  useEffect(() => {
    if (cooldownSeconds <= 0) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    timerRef.current = setInterval(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [cooldownSeconds]);

  if (!isOpen) return null;

  async function handleSendOtp(e?: FormEvent) {
    if (e) e.preventDefault();
    if (!phone.trim()) {
      setError("Please enter your registered phone number.");
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      const res = await authService.forgotPassword(phone.trim());
      setStep("OTP");
      setCooldownSeconds(res.resendCooldownSeconds || 60);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "WhatsApp recovery is currently unavailable. Please try again later."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!/^\d{6}$/.test(otp.trim())) {
      setError("Please enter the complete 6-digit code sent to your WhatsApp.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }

    const hasUpper = /[A-Z]/.test(newPassword);
    const hasLower = /[a-z]/.test(newPassword);
    const hasNumber = /[0-9]/.test(newPassword);
    const hasSpecial = /[^A-Za-z0-9]/.test(newPassword);

    if (newPassword.length < 8 || !hasUpper || !hasLower || !hasNumber || !hasSpecial) {
      setError(
        "Password must be at least 8 characters and include uppercase, lowercase, number, and special character."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.resetPassword({
        phone: phone.trim(),
        otp: otp.trim(),
        newPassword,
      });
      onSuccess(phone.trim());
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to reset password. Please check the code."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="recovery-modal-title"
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-200"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-100 text-emerald-700">
              <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2z" />
              </svg>
            </span>
            <h2 id="recovery-modal-title" className="font-display text-base font-bold text-ink">
              {t("WhatsApp Password Recovery")}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            disabled={isSubmitting}
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 transition"
          >
            ✕
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6">
          {loadingStatus ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Checking recovery availability…
            </div>
          ) : providerConfigured === false ? (
            /* Truthful Unconfigured State */
            <div className="space-y-4">
              <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                <p className="font-bold">WhatsApp Service Currently Unavailable</p>
                <p className="mt-1 text-slate-700 leading-relaxed">
                  Self-service password reset is not available yet. Automated WhatsApp password recovery requires an approved WhatsApp Business
                  provider integration which is not configured in this environment.
                </p>
                <p className="mt-2 text-slate-600">
                  Please sign in with your password, or contact your Nirmala Water Supplier
                  administrator for access assistance.
                </p>
              </div>

              <Button type="button" variant="secondary" className="w-full" onClick={onClose}>
                {t("Return to Sign In")}
              </Button>
            </div>
          ) : step === "PHONE" ? (
            /* Step 1: Request OTP */
            <form onSubmit={handleSendOtp} className="space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Enter your registered phone number. We will send a secure 6-digit one-time code to
                your WhatsApp.
              </p>

              <Input
                label={t("Registered Phone Number")}
                type="tel"
                required
                autoFocus
                autoComplete="tel"
                placeholder="+91 98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />

              {error && (
                <div role="alert" className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={isSubmitting} className="bg-emerald-600 hover:bg-emerald-700">
                  Send WhatsApp Code →
                </Button>
              </div>
            </form>
          ) : (
            /* Step 2: Verify & Reset */
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                <span className="text-slate-600">
                  Code sent to <strong className="text-slate-900">{phone}</strong>
                </span>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setStep("PHONE")}
                  className="font-bold text-primary-600 hover:underline"
                >
                  Change
                </button>
              </div>

              <Input
                label={t("6-Digit Verification Code")}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                required
                autoFocus
                placeholder="123456"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />

              <Input
                label={t("New Password")}
                type="password"
                required
                placeholder="Min. 8 chars with uppercase, number & symbol"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />

              <Input
                label={t("Confirm New Password")}
                type="password"
                required
                placeholder="Re-enter your new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />

              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Didn&apos;t get the code?</span>
                {cooldownSeconds > 0 ? (
                  <span className="font-medium text-slate-400">
                    Resend in {cooldownSeconds}s
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleSendOtp()}
                    className="font-bold text-emerald-600 hover:underline disabled:opacity-50"
                  >
                    Resend Code
                  </button>
                )}
              </div>

              {error && (
                <div role="alert" className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={isSubmitting}>
                  Reset Password & Sign In
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
