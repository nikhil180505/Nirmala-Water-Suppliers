"use client";

import { useState, FormEvent, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/services/apiClient";
import { roleHome } from "@/lib/roleHome";
import { LoginForm } from "./LoginForm";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

interface PorterAuthFlowProps {
  initialMode?: "login" | "register";
}

export function PorterAuthFlow({ initialMode = "login" }: PorterAuthFlowProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoading, register } = useAuth();

  const [role, setRole] = useState<"CUSTOMER" | "SUPPLIER">("CUSTOMER");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // If already logged in, redirect to home/dashboard
  useEffect(() => {
    if (!isLoading && user) {
      router.replace(roleHome(user.role, searchParams.get("redirect")));
    }
  }, [isLoading, user, router, searchParams]);

  // If invoked in login mode, render the direct LoginForm
  if (initialMode === "login") {
    return <LoginForm />;
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Please enter your name.");
      return;
    }
    if (!phone.trim()) {
      setError("Please enter your mobile phone number (e.g. +91 98765 43210).");
      return;
    }
    if (!password || password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    setIsSubmitting(true);
    try {
      const newUser = await register({
        role,
        name: name.trim(),
        email: email.trim() || undefined,
        phone: phone.trim(),
        password,
      });

      if (typeof window !== "undefined") {
        localStorage.setItem("nws_onboarding_completed", "true");
      }

      router.push(roleHome(newUser.role, searchParams.get("redirect")));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Registration failed. Please check your details and try again.");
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
            Create an Account
          </span>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white leading-tight">
            Reliable Water Deliveries, Transparent Logistics.
          </h2>
          <p className="mt-4 text-sm text-slate-300 leading-relaxed max-w-sm">
            Join Nirmala Water Supplier to request tankers with real-time arrival estimates, or register your fleet as a verified supplier.
          </p>
        </div>

        <div className="relative my-8 aspect-[16/10] w-full rounded-2xl overflow-hidden border border-white/10 bg-black/30 p-2 shadow-xl">
          <Image
            src="/tanker-hero.svg"
            alt="Nirmala Water Supplier logistics"
            fill
            className="object-contain p-2"
          />
        </div>

        <div className="relative z-10 border-t border-white/10 pt-4 flex items-center justify-between text-xs text-slate-400">
          <span>Verified Platform</span>
          <span className="text-sky-400 font-semibold">Clean Logistics</span>
        </div>
      </aside>

      {/* Right Form Panel */}
      <div id="credentials" className="lg:col-span-7 flex items-center justify-center p-4 sm:p-12 scroll-mt-4">
        <div className="w-full max-w-md space-y-6">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-primary-600 block">
              Get Started
            </span>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-ink">
              Create your Nirmala Water Supplier account
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Select your account type and fill in your details below.
            </p>
          </div>

          <Card className="p-6 sm:p-8 rounded-2xl border border-slate-200 bg-white shadow-sm">
            <form onSubmit={handleRegister} className="space-y-4">
              {/* Account Type Toggle */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Account Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRole("CUSTOMER")}
                    className={`rounded-xl py-2.5 px-3 text-xs font-bold border transition min-h-[44px] ${
                      role === "CUSTOMER"
                        ? "border-primary-600 bg-primary-50 text-primary-700 ring-1 ring-primary-600"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    Customer (Order Water)
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole("SUPPLIER")}
                    className={`rounded-xl py-2.5 px-3 text-xs font-bold border transition min-h-[44px] ${
                      role === "SUPPLIER"
                        ? "border-primary-600 bg-primary-50 text-primary-700 ring-1 ring-primary-600"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    Supplier (Fleet Owner)
                  </button>
                </div>
              </div>

              {/* Full Name */}
              <Input
                label={role === "CUSTOMER" ? "Full Name" : "Business / Fleet Name"}
                type="text"
                required
                placeholder={role === "CUSTOMER" ? "e.g. Rahul Sharma" : "e.g. Sharma Water Carriers"}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />

              {/* Mobile Phone Number */}
              <Input
                label="Mobile Phone Number"
                type="tel"
                inputMode="tel"
                required
                placeholder="+91 98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />

              {/* Email Address */}
              <Input
                label="Email Address (Optional)"
                type="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />

              {/* Password */}
              <Input
                label="Password (min 8 characters)"
                type="password"
                required
                autoComplete="new-password"
                placeholder="Create a secure password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />

              {error && (
                <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <Button type="submit" size="lg" isLoading={isSubmitting} className="w-full mt-2">
                Create Account →
              </Button>
            </form>
          </Card>

          <p className="text-center text-xs text-slate-500">
            Already have an account?{" "}
            <Link href="/login#credentials" className="font-bold text-primary-600 hover:underline">
              Sign In
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
