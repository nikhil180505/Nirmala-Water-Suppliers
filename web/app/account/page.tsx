"use client";

import { FormEvent, useEffect, useRef, useState, ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { addressService } from "@/services/addressService";
import type { Address } from "@/types/address";
import { ApiError } from "@/services/apiClient";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import { AddNewAddressForm } from "@/features/addresses/components/AddNewAddressForm";
import { supplierService } from "@/services/supplierService";
import type { SupplierProfile } from "@/types/supplier";
import { ServiceLocation } from "@/features/supplier/components/ServiceLocation";
import { useLocale } from "@/i18n/LocaleProvider";

export default function AccountProfilePage() {
  const {
    user,
    isLoading,
    updatePhone,
    updateProfile,
    uploadAvatar,
    changePassword,
    logout,
  } = useAuth();
  const router = useRouter();
  const { locale, setLocale, t } = useLocale();
  const {
    permission: pushPermission,
    status: pushStatus,
    isLoading: pushLoading,
    errorMessage: pushError,
    requestPermission: requestPushPermission,
    sendTestNotification,
  } = usePushNotifications();

  // Active sub-view or dialog modal: null | 'profile' | 'addresses' | 'gst' | 'password' | 'language' | 'support' | 'referral' | 'notifications'
  const [activeModal, setActiveModal] = useState<string | null>(null);

  // Profile Details state
  const [name, setName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState("");
  const [profileError, setProfileError] = useState("");

  // Saved Addresses state
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [supplierProfile, setSupplierProfile] = useState<SupplierProfile | null>(null);
  const [supplierProfileError, setSupplierProfileError] = useState("");
  const [loadingAddresses, setLoadingAddresses] = useState(false);
  const [showAddAddressForm, setShowAddAddressForm] = useState(false);

  // Avatar upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const [avatarSuccess, setAvatarSuccess] = useState("");

  // Phone number state
  const [phone, setPhone] = useState("");
  const [phoneCurrentPassword, setPhoneCurrentPassword] = useState("");
  const [phoneSaving, setPhoneSaving] = useState(false);
  const [phoneError, setPhoneError] = useState("");
  const [phoneSuccess, setPhoneSuccess] = useState("");

  // Change password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");

  // Language state
  const [testPushDispatched, setTestPushDispatched] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login#credentials");
    }
  }, [isLoading, user, router]);

  useEffect(() => {
    if (user) {
      setName(user.name ?? "");
      setBusinessName(user.businessName ?? "");
      setPhone(user.phone ?? "");
    }
  }, [user]);

  useEffect(() => {
    if (user?.role !== "SUPPLIER") return;
    supplierService.getMyProfile().then(setSupplierProfile).catch((err) => {
      setSupplierProfileError(err instanceof ApiError ? err.message : "Unable to load supplier details.");
    });
  }, [user]);
  // Load addresses when opening addresses modal
  useEffect(() => {
    if (activeModal === "addresses" && user?.role === "CUSTOMER") {
      setLoadingAddresses(true);
      addressService
        .getMine()
        .then((items) => setAddresses(items))
        .catch(() => setAddresses([]))
        .finally(() => setLoadingAddresses(false));
    }
  }, [activeModal, user]);

  if (isLoading || !user) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const roleLabel =
    user.role === "CUSTOMER"
      ? "Customer Account"
      : user.role === "SUPPLIER"
      ? "Supplier / Fleet Driver"
      : "Admin Account";

  const initials = (user.name || user.businessName || user.email || user.phone || "U")
    .slice(0, 2)
    .toUpperCase();

  async function handleAvatarChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setAvatarError("");
    setAvatarSuccess("");
    setAvatarUploading(true);

    try {
      const formData = new FormData();
      formData.append("avatar", file);
      await uploadAvatar(formData);
      setAvatarSuccess("Profile photo updated successfully.");
    } catch (err) {
      setAvatarError(err instanceof ApiError ? err.message : "Unable to upload profile photo.");
    } finally {
      setAvatarUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleProfileSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setProfileError("");
    setProfileSuccess("");
    setProfileSaving(true);

    try {
      await updateProfile({
        name: user?.role === "CUSTOMER" ? name.trim() : undefined,
        businessName: user?.role === "SUPPLIER" ? businessName.trim() : undefined,
      });
      setProfileSuccess("Account details saved successfully.");
      setTimeout(() => {
        setActiveModal(null);
        setProfileSuccess("");
      }, 1200);
    } catch (err) {
      setProfileError(err instanceof ApiError ? err.message : "Unable to update account details.");
    } finally {
      setProfileSaving(false);
    }
  }

  async function handlePhoneSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPhoneError("");
    setPhoneSuccess("");
    setPhoneSaving(true);

    try {
      const updated = await updatePhone(phone, phoneCurrentPassword);
      setPhone(updated.phone ?? "");
      setPhoneCurrentPassword("");
      setPhoneSuccess("Phone number saved. Use it to sign in.");
    } catch (err) {
      setPhoneError(err instanceof ApiError ? err.message : "Unable to update phone number.");
    } finally {
      setPhoneSaving(false);
    }
  }

  async function handlePasswordSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");

    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }

    setPasswordSaving(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Password changed successfully.");
      setTimeout(() => {
        setActiveModal(null);
        setPasswordSuccess("");
      }, 1500);
    } catch (err) {
      setPasswordError(err instanceof ApiError ? err.message : "Unable to change password.");
    } finally {
      setPasswordSaving(false);
    }
  }

  async function handleTriggerTestPush() {
    setTestPushDispatched(false);
    try {
      await sendTestNotification();
      setTestPushDispatched(true);
    } catch {
      // Handled in hook
    }
  }

  async function handleLogoutClick() {
    await logout();
    router.replace("/login#credentials");
  }

  const workspaceLinks = user.role === "ADMIN"
    ? [{ href: "/admin", label: "Home" }, { href: "/admin/operations", label: "Operations" }, { href: "/admin/analytics", label: "Analytics" }, { href: "/account", label: "Account" }]
    : [{ href: "/supplier", label: "Home" }, { href: "/supplier/orders", label: "Orders" }, { href: "/supplier/analytics", label: "Analytics" }, { href: "/account", label: "Account" }];
  return (
    <main className="mx-auto max-w-2xl px-4 py-6 sm:px-6 sm:py-10 pb-24">
      {user.role !== "CUSTOMER" && <>
        <nav aria-label="Workspace navigation" className="account-workspace-nav mb-6 hidden border-b border-line md:gap-6">
          {workspaceLinks.map((item) => <Link key={item.href} href={item.href} aria-current={item.href === "/account" ? "page" : undefined} className="inline-flex min-h-11 items-center text-sm font-medium text-ink-muted hover:text-primary-700">{item.label}</Link>)}
        </nav>
      </>}
      {/* Hidden file input for avatar */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleAvatarChange}
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
      />

      {/* TOP USER PROFILE HEADER CARD (Matches Reference Screenshot 4) */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
            {/* User Avatar */}
            <div
              onClick={() => fileInputRef.current?.click()}
              className="group relative h-16 w-16 sm:h-20 sm:w-20 shrink-0 cursor-pointer overflow-hidden rounded-full border-2 border-primary-500 bg-slate-100 shadow-md transition hover:opacity-90"
              title="Click to change photo"
            >
              {user.avatarUrl ? (
                <Image src={user.avatarUrl} alt="User Avatar" fill className="object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary-600 via-primary-500 to-sky-600 text-xl font-black text-white">
                  {initials}
                </div>
              )}
              {avatarUploading && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white">
                  <Spinner className="h-5 w-5" />
                </div>
              )}
              <span className="absolute bottom-0 inset-x-0 bg-black/40 text-[9px] text-white text-center py-0.5 opacity-0 group-hover:opacity-100 transition">
                Edit
              </span>
            </div>

            {/* User Name & Contact Details */}
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 truncate">
                {user.role === "SUPPLIER"
                  ? user.businessName || "Fleet Supplier"
                  : user.role === "ADMIN"
                  ? user.name || "Administrator"
                  : user.name || "Customer"}
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="truncate">{user.email || user.phone}</span>
                {user.email && (
                  <span className="text-xs font-bold text-primary-600">
                    Verified ✓
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Phone: {user.phone ?? "Not added"} · {roleLabel}
              </p>
            </div>
          </div>

          {/* View Profile Action */}
          <button
            type="button"
            onClick={() => setActiveModal("profile")}
            className="flex items-center gap-1 text-xs font-bold text-primary-600 hover:text-primary-700 py-1 px-2 rounded-lg hover:bg-primary-50 transition shrink-0"
          >
            <span>View</span>
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>

        {/* Role-specific application links */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          {user.role === "ADMIN" && (
            <span className="text-xs text-slate-500">Operations Control Account</span>
          )}

          {user.role === "SUPPLIER" && (
            <Link
              href="/supplier"
              className="inline-flex items-center gap-1 rounded-xl bg-primary-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-primary-500 transition"
            >
              <span>Supplier Console →</span>
            </Link>
          )}

          {user.role === "ADMIN" && (
            <Link
              href="/admin"
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-500 transition"
            >
              <span>Go to Admin Dashboard →</span>
            </Link>
          )}
        </div>
      </section>

      {/* Role-specific management card */}
      {user.role === "CUSTOMER" && (
        <section className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm divide-y divide-slate-100">
          {/* Saved Addresses */}
          <button
            type="button"
            onClick={() => setActiveModal("addresses")}
            className="w-full flex items-center justify-between p-4 hover:bg-slate-50 transition text-left"
          >
            <div className="flex items-center gap-3.5">
              <div>
                <p className="text-sm font-bold text-slate-900">Saved Delivery Addresses</p>
                <p className="text-[11px] text-slate-500">Manage frequent water delivery locations</p>
              </div>
            </div>
            <svg className="h-5 w-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </button>

        </section>
      )}

      {user.role === "SUPPLIER" && (
        <section className="mt-4 space-y-5">
          <div id="my-tanker" className="overflow-hidden border-y border-slate-200 bg-white">
            <Link href="/supplier/tankers" className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50">
              <span><span className="block text-sm font-semibold text-slate-900">My tanker</span><span className="mt-1 block text-xs text-slate-500">View tanker details, availability, and photos</span></span><span aria-hidden="true" className="text-primary-700">→</span>
            </Link>
          </div>
          {supplierProfileError && <p role="alert" className="text-sm text-rose-700">{supplierProfileError}</p>}
          {supplierProfile && <div id="water-supply-location"><ServiceLocation profile={supplierProfile} onUpdated={setSupplierProfile} /></div>}
          {!supplierProfile && !supplierProfileError && <div className="py-4"><Spinner /></div>}
        </section>
      )}

      {/* Settings, Security & Support Card */}
      <section className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm divide-y divide-slate-100">
        {/* Push Notification Settings */}
        <button
          type="button"
          onClick={() => setActiveModal("notifications")}
          className="w-full flex items-center justify-between p-4.5 hover:bg-slate-50 transition text-left"
        >
          <div className="flex items-center gap-3.5">
            <div>
              <p className="text-sm font-bold text-slate-900">Notification Settings</p>
              <p className="text-[11px] text-slate-500">Live order tracking and tanker alerts</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                pushPermission === "granted"
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {pushPermission === "granted" ? "Enabled" : "Configure"}
            </span>
            <svg className="h-5 w-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </div>
        </button>

        {/* Change Password / Security */}
        <button
          type="button"
          onClick={() => setActiveModal("password")}
          className="w-full flex items-center justify-between p-4.5 hover:bg-slate-50 transition text-left"
        >
          <div className="flex items-center gap-3.5">
            <div>
              <p className="text-sm font-bold text-slate-900">Security & Password</p>
              <p className="text-[11px] text-slate-500">Update account password</p>
            </div>
          </div>
          <svg className="h-5 w-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </button>

        {/* Help & Support */}
        <button
          type="button"
          onClick={() => setActiveModal("support")}
          className="w-full flex items-center justify-between p-4.5 hover:bg-slate-50 transition text-left"
        >
          <div className="flex items-center gap-3.5">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-blue-50 text-blue-600 text-base">
              ?
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">Help & Support</p>
              <p className="text-[11px] text-slate-500">Customer care & FAQs</p>
            </div>
          </div>
          <svg className="h-5 w-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </button>

        {/* Change Language */}
        <button
          type="button"
          onClick={() => setActiveModal("language")}
          className="w-full flex items-center justify-between p-4.5 hover:bg-slate-50 transition text-left"
        >
          <div className="flex items-center gap-3.5">
            <div>
              <p className="text-sm font-bold text-slate-900">Change Language</p>
              <p className="text-[11px] text-slate-500">{t("Current:")} {locale === "hi" ? "हिन्दी" : t("English")}</p>
            </div>
          </div>
          <svg className="h-5 w-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </button>

        {/* Logout */}
        <button
          type="button"
          onClick={() => void handleLogoutClick()}
          className="w-full flex items-center justify-between p-4.5 hover:bg-rose-50 transition text-left group"
        >
          <div className="flex items-center gap-3.5">
            <div>
              <p className="text-sm font-bold text-rose-600">Log Out</p>
              <p className="text-[11px] text-slate-400">Sign out of this session</p>
            </div>
          </div>
          <svg className="h-5 w-5 text-rose-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
        </button>
      </section>

      {/* --- SUB-VIEW MODALS --- */}

      {/* 1. Profile Details & Phone Modal */}
      {activeModal === "profile" && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h2 className="font-display text-lg font-bold text-ink">Edit Profile Details</h2>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleProfileSubmit} className="mt-4 space-y-4">
              {user.role === "CUSTOMER" ? (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 p-2.5 text-sm text-ink min-h-[44px]"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">Business Name</label>
                  <input
                    type="text"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 p-2.5 text-sm text-ink min-h-[44px]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">Email Address</label>
                <input
                  type="text"
                  disabled
                  value={user.email ?? "No email linked (Phone-only login)"}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-sm text-slate-500 cursor-not-allowed min-h-[44px]"
                />
              </div>

              {profileError && <p className="text-xs font-medium text-rose-600">{profileError}</p>}
              {profileSuccess && <p className="text-xs font-medium text-emerald-600">{profileSuccess}</p>}

              <button
                type="submit"
                disabled={profileSaving}
                className="w-full rounded-xl bg-primary-600 py-3 text-xs font-bold text-white hover:bg-primary-500 transition disabled:opacity-50 min-h-[44px]"
              >
                {profileSaving ? "Saving…" : "Save Details"}
              </button>
            </form>

            <div className="mt-6 border-t border-slate-100 pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">Registered Phone Number</h3>
              <form onSubmit={handlePhoneSubmit} className="space-y-3">
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-sm min-h-[44px]"
                />
                <input
                  type="password"
                  required
                  placeholder="Current password to confirm phone update"
                  value={phoneCurrentPassword}
                  onChange={(e) => setPhoneCurrentPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-sm min-h-[44px]"
                />
                {phoneError && <p className="text-xs text-rose-600">{phoneError}</p>}
                {phoneSuccess && <p className="text-xs text-emerald-600">{phoneSuccess}</p>}
                <button
                  type="submit"
                  disabled={phoneSaving}
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 transition min-h-[44px]"
                >
                  {phoneSaving ? "Updating Phone…" : "Update Phone"}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* 2. Saved Addresses Modal */}
      {activeModal === "addresses" && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-ink">Saved Delivery Addresses</h2>
                <p className="text-xs text-slate-500">Pick or add a new delivery location</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveModal(null);
                  setShowAddAddressForm(false);
                }}
                className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            {showAddAddressForm ? (
              <div className="mt-4">
                <AddNewAddressForm
                  onCreated={(newAddr) => {
                    setAddresses((prev) => [newAddr, ...prev]);
                    setShowAddAddressForm(false);
                  }}
                  onCancel={() => setShowAddAddressForm(false)}
                />
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <button
                  type="button"
                  onClick={() => setShowAddAddressForm(true)}
                  className="w-full flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary-300 bg-primary-50/50 p-4 text-xs font-bold text-primary-700 hover:bg-primary-50 transition min-h-[44px]"
                >
                  <span className="text-base">+</span>
                  <span>Add New Address</span>
                </button>

                {loadingAddresses ? (
                  <div className="flex justify-center py-6">
                    <Spinner />
                  </div>
                ) : addresses.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    No saved addresses yet. Tap above to add one.
                  </p>
                ) : (
                  addresses.map((addr) => (
                    <div
                      key={addr.id}
                      className="rounded-2xl border border-slate-200 p-4 flex items-start justify-between gap-3"
                    >
                      <div>
                        <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          {addr.label || "Address"}
                        </span>
                        <p className="mt-1 text-xs font-semibold text-slate-800">{addr.formattedAddress}</p>
                        {addr.landmark && (
                          <p className="text-[11px] text-slate-400 mt-0.5">Near: {addr.landmark}</p>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. Notification Settings Modal */}
      {activeModal === "notifications" && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h2 className="font-display text-lg font-bold text-ink">Push Notification Alerts</h2>
              <button
                type="button"
                onClick={() => {
                  setActiveModal(null);
                  setTestPushDispatched(false);
                }}
                className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">Browser Delivery Updates</h3>
                    <p className="text-[11px] text-slate-500">Allow browser alerts for delivery updates. No paid plan is needed.</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                      pushPermission === "granted"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {pushPermission === "granted" ? "Allowed in this browser" : pushPermission === "denied" ? "Blocked in browser settings" : pushPermission === "unsupported" ? "Not supported here" : "Not enabled"}
                  </span>
                </div>

                {pushPermission !== "granted" ? (
                  <button
                    type="button"
                    disabled={pushLoading}
                    onClick={() => void requestPushPermission()}
                    className="mt-3 w-full rounded-xl bg-primary-600 py-2.5 text-xs font-bold text-white hover:bg-primary-500 transition disabled:opacity-50 min-h-[44px]"
                  >
                    {pushLoading ? "Requesting…" : "Enable Notifications"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={pushLoading}
                    onClick={() => void handleTriggerTestPush()}
                    className="mt-3 w-full rounded-xl border border-primary-600 bg-white py-2.5 text-xs font-bold text-primary-700 hover:bg-primary-50 transition min-h-[44px]"
                  >
                    {pushLoading ? "Sending…" : "Send Test Notification ””"}
                  </button>
                )}

                {testPushDispatched && (
                  <p role="status" className="mt-2 text-xs font-semibold text-emerald-600">
                    ✓ Test notification sent! Check your device notifications.
                  </p>
                )}
                {pushError && (
                  <p role="alert" className="mt-2 text-xs font-semibold text-rose-600">
                    {pushError}
                  </p>
                )}
              </div>

              {pushStatus && (
                <div className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-500 space-y-1">
                  <p>Registered Devices: <strong>{pushStatus.registeredDevices}</strong></p>
                  <p>Delivery Mode: <strong>{pushStatus.environment.mode}</strong></p>
                  {pushStatus.environment.mode === "unavailable" && <p role="status" className="pt-1 text-amber-800">Push delivery is not connected in this app yet. In-app order updates are available; no paid plan is required.</p>}
                  {pushStatus.environment.mode === "pending-cloud-credentials" && <p role="status" className="pt-1 text-amber-800">Browser push needs notification delivery credentials on the server. This is an app setup requirement, not a paid user plan.</p>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. Change Password Modal */}
      {activeModal === "password" && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h2 className="font-display text-lg font-bold text-ink">Change Account Password</h2>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <form onSubmit={handlePasswordSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">Current Password</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 p-2.5 text-sm min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">New Password</label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 p-2.5 text-sm min-h-[44px]"
                />
                <p className="mt-0.5 text-[11px] text-slate-400">At least 8 characters</p>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">Confirm New Password</label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 p-2.5 text-sm min-h-[44px]"
                />
              </div>

              {passwordError && <p className="text-xs text-rose-600">{passwordError}</p>}
              {passwordSuccess && <p className="text-xs text-emerald-600">{passwordSuccess}</p>}

              <button
                type="submit"
                disabled={passwordSaving}
                className="w-full rounded-xl bg-slate-900 py-3 text-xs font-bold text-white hover:bg-slate-800 transition disabled:opacity-50 min-h-[44px]"
              >
                {passwordSaving ? "Updating…" : "Update Password"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 6. Change Language Modal */}
      {activeModal === "language" && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h2 className="font-display text-lg font-bold text-ink">{t("Select Language")}</h2>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {[
                { code: "en", name: "English" },
                { code: "hi", name: "हिन्दी" },
              ].map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    setLocale(lang.code as "en" | "hi");
                    setActiveModal(null);
                  }}
                  className={`w-full flex items-center justify-between rounded-xl p-3 text-sm font-semibold transition ${
                    locale === lang.code
                      ? "bg-primary-50 text-primary-700 border border-primary-300"
                      : "hover:bg-slate-50 text-slate-700"
                  }`}
                >
                  <span>{t(lang.name)}</span>
                  {locale === lang.code && <span>✓</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 7. Help & Support Modal */}
      {activeModal === "support" && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h2 className="font-display text-lg font-bold text-ink">Nirmala Water Supplier Support</h2>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-slate-600"><p>For a booking update, open your order details.</p><Link href={user.role === "SUPPLIER" ? "/supplier/orders" : user.role === "ADMIN" ? "/admin/orders" : "/orders"} className="inline-flex min-h-11 items-center font-semibold text-primary-700 hover:underline">Open orders →</Link></div>
          </div>
        </div>
      )}
    </main>
  );
}









