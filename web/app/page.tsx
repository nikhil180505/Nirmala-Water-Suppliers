"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useUserLocation } from "@/hooks/useUserLocation";
import { LocationPickerSheet } from "@/components/location/LocationPickerSheet";
import { FirstLaunchLocationModal } from "@/components/location/FirstLaunchLocationModal";
import { orderService } from "@/services/orderService";
import { addressService } from "@/services/addressService";
import type { Order } from "@/types/order";
import { Spinner } from "@/components/ui/Spinner";
import { useLocale } from "@/i18n/LocaleProvider";

const ACTIVE_STATUSES = ["PENDING", "ACCEPTED", "DISPATCHED", "ARRIVED", "DELIVERING"];

export default function HomePage() {
  const { user, isLoading } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const {
    currentLocation,
    permissionState,
    errorMessage: locationError,
    isOnboardingCompleted,
    isLocationModalOpen,
    setIsLocationModalOpen,
    requestBrowserLocation,
    setManualLocation,
    dismissOnboarding,
  } = useUserLocation();
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [savedAddressResolved, setSavedAddressResolved] = useState(false);

  useEffect(() => {
    if (!isLoading && user?.role === "SUPPLIER") router.replace("/supplier");
    if (!isLoading && user?.role === "ADMIN") router.replace("/admin");
  }, [isLoading, router, user]);

  useEffect(() => {
    if (user?.role !== "CUSTOMER") return;
    orderService.getMine().then((res) => {
      setActiveOrder(res.items.find((order) => ACTIVE_STATUSES.includes(order.status)) ?? null);
    }).catch(() => setActiveOrder(null));
  }, [user]);

  if (!isLoading && user && user.role !== "CUSTOMER") {
    return <div className="flex justify-center py-24"><Spinner /></div>;
  }

  function startBooking() {
    sessionStorage.setItem("nws:request-location", JSON.stringify({
      location: currentLocation.address,
      coords: currentLocation.coords,
    }));
    router.push("/request-tanker");
  }

  return (
    <div className="min-h-[calc(100vh-76px)] bg-surface pb-24 text-ink">
      <FirstLaunchLocationModal
        isOpen={!isLoading && savedAddressResolved && (!user || user.role === "CUSTOMER") && !isOnboardingCompleted && permissionState === "prompt"}
        permissionState={permissionState}
        errorMessage={locationError}
        onRequestLocation={requestBrowserLocation}
        onOpenManualPicker={() => setIsLocationModalOpen(true)}
        onDismiss={dismissOnboarding}
      />
      <LocationPickerSheet
        isOpen={isLocationModalOpen}
        onClose={() => setIsLocationModalOpen(false)}
        permissionState={permissionState}
        errorMessage={locationError}
        currentLocation={currentLocation}
        onRequestLocation={requestBrowserLocation}
        onSelectManual={setManualLocation}
      />

      <div className="mx-auto max-w-2xl px-4 pb-8 pt-6 sm:px-6 sm:pt-10">
        <button
          type="button"
          onClick={() => setIsLocationModalOpen(true)}
          className="flex min-h-12 w-full items-center justify-between gap-3 border-b border-line py-3 text-left"
          aria-label={`${t("Delivery location")}: ${currentLocation.address}. ${t("Change")}`}
        >
          <span className="min-w-0">
            <span className="block text-xs font-medium text-ink-muted">{t("Deliver to")}</span>
            <span className="block truncate text-sm font-semibold text-ink">{currentLocation.address}</span>
          </span>
          <span className="shrink-0 text-sm font-semibold text-primary-700">{t("Change")}</span>
        </button>

        <section className="py-10 sm:py-14">
          <h1 className="max-w-lg font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {t("Water delivery, when you need it.")}
          </h1>
          <p className="mt-3 max-w-md text-base leading-7 text-ink-muted">
            {t("Choose a delivery location and see available tanker sizes, water types, and prices before you send a request.")}
          </p>
          <button
            type="button"
            onClick={startBooking}
            className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-primary-600 px-5 py-3 text-base font-semibold text-white hover:bg-primary-700 sm:w-auto"
          >
            {t("Book a water tanker")}
          </button>
          <p className="mt-3 text-sm"><Link href="/tankers" className="font-medium text-primary-700 hover:underline">{t("View tanker types and pricing")}</Link></p>
        </section>

        {activeOrder && (
          <section className="border-t border-line py-5" aria-labelledby="active-order-title">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="active-order-title" className="text-sm font-semibold text-ink">{t("Current order")}</h2>
                <p className="mt-1 text-sm text-ink-muted">#{activeOrder.orderNumber} · {activeOrder.status.toLowerCase().replaceAll("_", " ")}</p>
              </div>
              <Link href={`/orders/${activeOrder.id}`} className="inline-flex min-h-11 items-center font-semibold text-primary-700 hover:underline">
                {t("View order")}
              </Link>
            </div>
          </section>
        )}

        {user?.role === "CUSTOMER" && (
          <nav aria-label="Booking shortcuts" className="grid grid-cols-2 border-t border-line py-5 text-sm">
            <Link href="/orders" className="min-h-11 py-2 font-semibold text-primary-700 hover:underline">{t("Your orders")} <span aria-hidden="true">→</span></Link>
            <Link href="/account" className="min-h-11 py-2 font-semibold text-primary-700 hover:underline">{t("Account")} <span aria-hidden="true">→</span></Link>
          </nav>
        )}
      </div>
    </div>
  );
}







