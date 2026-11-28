"use client";

import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { tankerService } from "@/services/tankerService";
import { addressService } from "@/services/addressService";
import { tankerRequestService } from "@/services/tankerRequestService";
import { ApiError } from "@/services/apiClient";
import type { TankerCapacity, WaterType } from "@/types/tanker";
import type { TankerPricingQuote } from "@/types/tanker";
import type { Address } from "@/types/address";
import { Card } from "@/components/ui/Card";
import { formatCurrency } from "@/utils/decimal";
import { getCurrentCoordinates, geolocationErrorMessage } from "@/utils/geolocation";
import { ONLINE_PAYMENT_NOTE } from "@/utils/payment";
import type { PaymentMethod, RequestAvailabilityEstimate } from "@/types/tankerRequest";
import { Spinner } from "@/components/ui/Spinner";
import { AddNewAddressForm } from "@/features/addresses/components/AddNewAddressForm";
import { MAX_SAVED_ADDRESSES, addressLimitMessage } from "@/utils/addressLimits";
import { formatDeliveryWindow, formatEstimatedArrival } from "@/utils/deliveryWindow";
import LocationMapPicker from "@/features/location/LocationMapPicker";
import { deliveryScheduleService } from "@/services/deliveryScheduleService";
import type { ScheduleFrequency } from "@/types/schedule";
import { useLocale } from "@/i18n/LocaleProvider";

function RequestTankerPageContent() {
  const router = useRouter();
  const params = useSearchParams();
  const capacityParam = params.get("capacity");
  const { user, isLoading: authLoading } = useAuth();
  const { t } = useLocale();

  // Wizard state: 1: Location, 2: Tanker & Water, 3: Details, 4: Confirm
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4>(1);

  const [capacities, setCapacities] = useState<TankerCapacity[]>([]);
  const [waterTypes, setWaterTypes] = useState<WaterType[]>([]);
  const [availablePairs, setAvailablePairs] = useState<{ capacityId: string; waterTypeId: string; available?: boolean; activeTankerCount?: number; availableTankerCount?: number }[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [quote, setQuote] = useState<TankerPricingQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [requestContextReady, setRequestContextReady] = useState(false);

  const [capacityId, setCapacityId] = useState(params.get("capacityId") ?? "");
  const [waterTypeId, setWaterTypeId] = useState(params.get("waterTypeId") ?? "");
  const [addressId, setAddressId] = useState("");
  const initialAddressId = useRef<string | null>(null);
  const [locationText, setLocationText] = useState(params.get("location") ?? "");
  const [locationAccuracyMeters, setLocationAccuracyMeters] = useState<number | null>(null);
  const [locationCapturedAt, setLocationCapturedAt] = useState<string | null>(null);

  const initialLat = params.get("latitude");
  const initialLng = params.get("longitude");
  const [currentCoords, setCurrentCoords] = useState<{ lat: number; lng: number } | null>(() => {
    const lat = Number(initialLat);
    const lng = Number(initialLng);
    return initialLat && initialLng && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
      ? { lat, lng }
      : null;
  });

  const hasHomepageLocation = useRef(currentCoords !== null);
  const [locationLoading, setLocationLoading] = useState(false);
  const [showAddAddress, setShowAddAddress] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("COD");
  const [customerNote, setCustomerNote] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [availabilityPreview, setAvailabilityPreview] = useState<RequestAvailabilityEstimate | null>(null);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [estimateDialogOpen, setEstimateDialogOpen] = useState(false);
  const [estimateRetryKey, setEstimateRetryKey] = useState(0);
  const cancelDraftRef = useRef(false);
  const bookingKey = useRef<string | null>(null);
  const bookingKeyScope = useRef<string | null>(null);
  const generatedAddressId = useRef<string | null>(null);

  // Delivery timing mode (instant vs scheduled/recurring)
  const [timingMode, setTimingMode] = useState<"INSTANT" | "SCHEDULE">("INSTANT");
  const [scheduleFrequency, setScheduleFrequency] = useState<ScheduleFrequency>("EVERY_TWO_DAYS");
  const [scheduleStartDate, setScheduleStartDate] = useState(() => {
    const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [scheduleDeliveryTime, setScheduleDeliveryTime] = useState("09:00");
  const [scheduleEndDate, setScheduleEndDate] = useState("");

  const confirmEstimateRef = useRef<HTMLDivElement>(null);
  const confirmHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!estimateDialogOpen) return;
    const previousBodyOverflow = document.body.style.overflow;
    const previousDocumentOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousDocumentOverflow;
    };
  }, [estimateDialogOpen]);

  useEffect(() => {
    setEstimateDialogOpen(activeStep === 4);
  }, [activeStep]);

  useEffect(() => {
    setAvailabilityPreview(null);
    setAvailabilityError(null);
  }, [capacityId, waterTypeId, addressId, quantity, currentCoords]);

  // Keep the estimate visible after Step 4 is mounted and after the async
  // estimate replaces its loading state. In Capacitor, use an immediate
  // document scroll because WebView smooth-scroll can be interrupted by the
  // fixed action bar and the estimate sheet opening.
  useLayoutEffect(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (activeStep === 4) {
      let secondFrame = 0;
      const scrollToEstimate = () => {
        const target = confirmEstimateRef.current;
        if (!target?.isConnected) return;
        const headerHeight = document.querySelector("header")?.getBoundingClientRect().height ?? 0;
        const targetTop = window.scrollY + target.getBoundingClientRect().top - headerHeight - 12;
        const nativeShell = document.body.classList.contains("capacitor-app");
        window.scrollTo({
          top: Math.max(0, targetTop),
          behavior: nativeShell || prefersReducedMotion ? "auto" : "smooth",
        });
        const focusTarget = estimateDialogOpen
          ? document.getElementById("delivery-window-title")
          : confirmHeadingRef.current;
        focusTarget?.focus({ preventScroll: true });
      };
      const firstFrame = window.requestAnimationFrame(() => {
        secondFrame = window.requestAnimationFrame(scrollToEstimate);
      });
      const settleTimer = window.setTimeout(scrollToEstimate, 220);
      return () => {
        window.cancelAnimationFrame(firstFrame);
        window.cancelAnimationFrame(secondFrame);
        window.clearTimeout(settleTimer);
      };
    }
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
  }, [activeStep, availabilityPreview, estimateDialogOpen]);

  // Proactively fetch availability estimate when entering Step 4
  useEffect(() => {
    if (activeStep === 4 && !availabilityPreview && !submitting && capacityId && waterTypeId) {
      setAvailabilityError(null);
      let cancelled = false;
      const getEstimate = async () => {
        try {
          let selectedAddressId = addressId || generatedAddressId.current || "";
          if (!selectedAddressId && currentCoords) {
            const address = await addressService.createTemporary({
              label: t("Delivery Point"),
              formattedAddress: locationText.trim() || "Pinned location",
              latitude: currentCoords.lat,
              longitude: currentCoords.lng,
              locationAccuracyMeters: locationAccuracyMeters ?? undefined,
              locationCapturedAt: locationCapturedAt ?? undefined,
            });
            selectedAddressId = address.id;
            generatedAddressId.current = address.id;
          }
          if (selectedAddressId && !cancelled) {
            const est = await tankerRequestService.estimate({ capacityId, waterTypeId, addressId: selectedAddressId, quantity });
            if (!cancelled) {
              setAvailabilityPreview(est);
              setQuote(est.quote);
            }
          }
        } catch (err) {
          if (!cancelled) {
            setAvailabilityError(err instanceof ApiError ? err.message : "Could not calculate a delivery estimate. Check your connection and try again.");
          }
        }
      };
      void getEstimate();
      return () => { cancelled = true; };
    }
  }, [activeStep, availabilityPreview, submitting, capacityId, waterTypeId, addressId, currentCoords, quantity, locationText, locationAccuracyMeters, locationCapturedAt, estimateRetryKey, t]);

  // Restore stored session if returning or coming from home
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem("nws:request-location");
      if (stored) {
        const parsed = JSON.parse(stored);
        const lat = Number(parsed.coords?.lat);
        const lng = Number(parsed.coords?.lng);
        if (parsed.location) setLocationText(parsed.location);
        if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
          setCurrentCoords({ lat, lng });
          if (parsed.locationAccuracyMeters) setLocationAccuracyMeters(parsed.locationAccuracyMeters);
          if (parsed.locationCapturedAt) setLocationCapturedAt(parsed.locationCapturedAt);
          hasHomepageLocation.current = true;
        }
        if (parsed.capacityId) setCapacityId(parsed.capacityId);
        if (parsed.waterTypeId) setWaterTypeId(parsed.waterTypeId);
        if (parsed.addressId) { setAddressId(parsed.addressId); initialAddressId.current = parsed.addressId; }
        if (Number.isInteger(parsed.quantity) && parsed.quantity >= 1 && parsed.quantity <= 20) setQuantity(parsed.quantity);
        if (parsed.paymentMethod === "COD" || parsed.paymentMethod === "ONLINE") setPaymentMethod(parsed.paymentMethod);
        if (typeof parsed.customerNote === "string") setCustomerNote(parsed.customerNote.slice(0, 1000));
        if (parsed.timingMode === "INSTANT" || parsed.timingMode === "SCHEDULE") setTimingMode(parsed.timingMode);
        if (["EVERY_TWO_DAYS", "DAILY", "WEEKLY", "ONE_TIME"].includes(parsed.scheduleFrequency)) setScheduleFrequency(parsed.scheduleFrequency);
        if (typeof parsed.scheduleStartDate === "string") setScheduleStartDate(parsed.scheduleStartDate);
        if (typeof parsed.scheduleDeliveryTime === "string") setScheduleDeliveryTime(parsed.scheduleDeliveryTime);
        if (typeof parsed.scheduleEndDate === "string") setScheduleEndDate(parsed.scheduleEndDate);
        if ([1, 2, 3, 4].includes(parsed.activeStep)) setActiveStep(parsed.activeStep);
      }
    } catch {
      sessionStorage.removeItem("nws:request-location");
    }
    setRequestContextReady(true);
  }, []);

  useEffect(() => {
    if (!requestContextReady || cancelDraftRef.current) return;
    sessionStorage.setItem("nws:request-location", JSON.stringify({
      coords: currentCoords,
      location: locationText,
      locationAccuracyMeters,
      locationCapturedAt,
      capacityId,
      waterTypeId,
      addressId,
      quantity,
      paymentMethod,
      customerNote,
      timingMode,
      scheduleFrequency,
      scheduleStartDate,
      scheduleDeliveryTime,
      scheduleEndDate,
      activeStep,
    }));
  }, [requestContextReady, currentCoords, locationText, locationAccuracyMeters, locationCapturedAt, capacityId, waterTypeId, addressId, quantity, paymentMethod, customerNote, timingMode, scheduleFrequency, scheduleStartDate, scheduleDeliveryTime, scheduleEndDate, activeStep]);

  useEffect(() => {
    if (!authLoading && user && user.role !== "CUSTOMER") {
      router.replace(user.role === "SUPPLIER" ? "/supplier" : "/admin");
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!requestContextReady) return;
    if (!user) { setDetailsLoading(false); return; }
    let cancelled = false;
    addressService
      .getMine()
      .then((a) => {
        if (cancelled) return;
        setAddresses(a);
        const def = a.find((x) => x.isDefault) ?? a[0];
        const savedAddressId = initialAddressId.current;
        const selectedAddress = (savedAddressId && a.find((address) => address.id === savedAddressId)) || (!hasHomepageLocation.current ? def : undefined);
        if (selectedAddress) {
          setAddressId(selectedAddress.id);
          setCapacityId(selectedAddress.preferredCapacityId || "");
          setWaterTypeId(selectedAddress.preferredWaterTypeId || "");
          if (!hasHomepageLocation.current) {
            setCurrentCoords({ lat: Number(selectedAddress.latitude), lng: Number(selectedAddress.longitude) });
            setLocationText(selectedAddress.formattedAddress);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Unable to load saved addresses.");
      })
      .finally(() => {
        if (!cancelled) setDetailsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, requestContextReady]);

  // Load nearby options when coordinates are set
  useEffect(() => {
    let cancelled = false;
    if (!requestContextReady || !currentCoords) {
      setCapacities([]);
      setWaterTypes([]);
      setAvailablePairs([]);
      return;
    }
    setOptionsLoading(true);
    tankerService
      .getNearbyMarketplaceOptions(currentCoords.lat, currentCoords.lng)
      .then(({ capacities: nextCapacities, waterTypes: nextWaterTypes, pairs: nextPairs }) => {
        if (cancelled) return;
        setCapacities(nextCapacities);
        setWaterTypes(nextWaterTypes);
        setAvailablePairs(nextPairs);
        const matchedCapacity = capacityParam
          ? nextCapacities.find((c) => c.liters === Number(capacityParam))
          : undefined;
        if (matchedCapacity) {
          setCapacityId(matchedCapacity.id);
        } else if (!capacityId && !addressId && nextCapacities[0]) {
          setCapacityId(nextCapacities[0].id);
        }
        if (!waterTypeId && !addressId && nextWaterTypes[0]) {
          setWaterTypeId(nextWaterTypes[0].id);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ApiError ? err.message : "Unable to check nearby tanker availability.");
      })
      .finally(() => {
        if (!cancelled) setOptionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentCoords, requestContextReady, capacityId, waterTypeId, capacityParam, addressId]);

  // Load quote when capacity and water type are chosen
  useEffect(() => {
    if (!capacityId || !waterTypeId || !user) {
      setQuote(null);
      setQuoteError(null);
      return;
    }
    let cancelled = false;
    setQuote(null);
    setQuoteError(null);
    tankerService
      .getPricingQuote(capacityId, waterTypeId)
      .then((value) => {
        if (!cancelled) setQuote(value);
      })
      .catch((err) => {
        if (!cancelled) setQuoteError(err instanceof ApiError ? err.message : "Price is not available for this selection.");
      });
    return () => {
      cancelled = true;
    };
  }, [capacityId, waterTypeId, user]);

  async function captureCurrentLocation() {
    setError(null);
    setLocationError(null);
    setLocationLoading(true);
    try {
      const fix = await getCurrentCoordinates();
      setCurrentCoords({ lat: fix.latitude, lng: fix.longitude });
      setLocationAccuracyMeters(fix.accuracyMeters);
      setLocationCapturedAt(fix.capturedAt);
      setLocationText("Current GPS Location");
      setAddressId("");
      generatedAddressId.current = null;
    } catch (err) {
      setLocationError(geolocationErrorMessage(err));
    } finally {
      setLocationLoading(false);
    }
  }

  function persistBookingDraft(step: 1 | 2 | 3 | 4 = activeStep) {
    sessionStorage.setItem("nws:request-location", JSON.stringify({
      coords: currentCoords,
      location: locationText,
      locationAccuracyMeters,
      locationCapturedAt,
      capacityId,
      waterTypeId,
      addressId,
      quantity,
      paymentMethod,
      customerNote,
      timingMode,
      scheduleFrequency,
      scheduleStartDate,
      scheduleDeliveryTime,
      scheduleEndDate,
      activeStep: step,
    }));
  }

  function continueFromSelection() {
    if (!currentCoords || !capacityId || !waterTypeId) return;
    if (!user) {
      persistBookingDraft(3);
      router.push("/login?redirect=/request-tanker#credentials");
      return;
    }
    setActiveStep((prev) => (prev < 3 ? 3 : prev));
  }

  function editRequest() {
    setEstimateDialogOpen(false);
    setAvailabilityPreview(null);
    setError(null);
    setActiveStep(3);
  }

  function cancelBookingDraft() {
    cancelDraftRef.current = true;
    setEstimateDialogOpen(false);
    window.dispatchEvent(new Event("nws:native-history-reset"));
    sessionStorage.removeItem("nws:request-location");
    setAvailabilityPreview(null);
    setError(null);
    setActiveStep(1);
    router.replace("/");
  }

  async function handleFinalSubmit() {
    if (submitting) return;
    setError(null);
    if (!user) {
      persistBookingDraft();
      router.replace("/login?redirect=/request-tanker#credentials");
      return;
    }
    setSubmitting(true);
    try {
      let selectedAddressId = addressId || generatedAddressId.current || "";
      if (!selectedAddressId && currentCoords) {
        const address = await addressService.createTemporary({
          label: t("Delivery Point"),
          formattedAddress: locationText.trim() || "Pinned location",
          latitude: currentCoords.lat,
          longitude: currentCoords.lng,
          locationAccuracyMeters: locationAccuracyMeters ?? undefined,
          locationCapturedAt: locationCapturedAt ?? undefined,
        });
        selectedAddressId = address.id;
        generatedAddressId.current = address.id;
      }

      if (!selectedAddressId) {
        throw new Error("Please select an address or pinpoint on the map.");
      }

      if (timingMode === "SCHEDULE") {
        setError("Scheduled delivery processing is currently disabled for launch. Please book an on-demand tanker instead.");
        return;
      }

      const estimate = await tankerRequestService.estimate({ capacityId, waterTypeId, addressId: selectedAddressId, quantity });
      const priceChanged = !!quote && (quote.pricingRuleId !== estimate.quote.pricingRuleId || quote.totalAmount !== estimate.quote.totalAmount);
      setQuote(estimate.quote);
      if (availabilityPreview && availabilityPreview.availabilityRevision !== estimate.availabilityRevision) {
        setAvailabilityPreview(estimate);
        setError("Fleet availability changed. Review the refreshed provisional schedule and confirm again.");
        return;
      }
      if (!availabilityPreview) {
        setAvailabilityPreview(estimate);
        if (priceChanged) setError("The server price changed. Review the updated total before confirming.");
        return;
      }

      const keyScope = `${user?.id ?? "user"}:${selectedAddressId}:${capacityId}:${waterTypeId}:${quantity}`;
      if (bookingKeyScope.current !== keyScope) {
        bookingKeyScope.current = keyScope;
        bookingKey.current = sessionStorage.getItem(`nws:booking-key:${keyScope}`);
      }
      if (!bookingKey.current) {
        bookingKey.current = crypto.randomUUID();
        sessionStorage.setItem(`nws:booking-key:${keyScope}`, bookingKey.current);
      }

      const group = await tankerRequestService.create({
        capacityId,
        waterTypeId,
        addressId: selectedAddressId,
        quantity,
        idempotencyKey: bookingKey.current,
        availabilityRevision: estimate.availabilityRevision,
        confirmedAvailability: true,
        paymentMethod,
        customerNote: customerNote.trim() || undefined,
      });
      sessionStorage.removeItem("nws:request-location");
      sessionStorage.removeItem(`nws:booking-key:${keyScope}`);
      router.push(`/requests/${group.requests[0].id}`);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not create request.");
      setActiveStep(4);
    } finally {
      setSubmitting(false);
    }
  }

  if ((user && user.role !== "CUSTOMER") || detailsLoading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }

  const stepsList = [
    { num: 1, label: t("Location") },
    { num: 2, label: t("Tanker & Water") },
    { num: 3, label: t("Details") },
    { num: 4, label: t("Confirm") },
  ];
  const selectedPair = availablePairs.find((pair) => pair.capacityId === capacityId && pair.waterTypeId === waterTypeId);
  const selectedPairPriced = !!selectedPair;

  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 pb-32 sm:px-6 lg:px-8">
      {/* 4-Step Progress Indicator (Matches Mockup Panel 2) */}
      <div className="mb-8">
        <div className="flex items-center justify-between border-b border-slate-200 pb-5">
          <div className="flex flex-wrap items-center gap-2 sm:gap-6">
            {stepsList.map((s) => {
              const isActive = activeStep === s.num;
              const isPast = activeStep > s.num;
              return (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => {
                    if (s.num === 1) setActiveStep(1);
                    if (s.num === 2 && currentCoords) setActiveStep(2);
                    if (s.num === 3 && currentCoords && capacityId && waterTypeId) continueFromSelection();
                    if (s.num === 4 && currentCoords && capacityId && waterTypeId && quote) setActiveStep(4);
                  }}
                  className={`flex min-h-[44px] items-center gap-2 text-xs sm:text-sm font-bold transition ${
                    isActive
                      ? "text-primary-600"
                      : isPast
                      ? "text-emerald-600 cursor-pointer"
                      : "text-slate-400"
                  }`}
                >
                  <span
                    className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${
                      isActive
                        ? "bg-primary-600 text-white shadow-md shadow-primary-500/25"
                        : isPast
                        ? "bg-emerald-500 text-white"
                        : "bg-slate-200 text-slate-500"
                    }`}
                  >
                    {isPast ? "✓" : s.num}
                  </span>
                  <span>{s.label}</span>
                  {s.num < 4 && <span className="text-slate-300 ml-1">/</span>}
                </button>
              );
            })}
          </div>

          <div className="hidden md:block text-right">
            <span className="text-xs text-slate-400">Step {activeStep} of 4</span>
            <p className="text-xs font-bold text-ink">
              {activeStep === 1
                ? "Set Delivery Location"
                : activeStep === 2
                ? "Select Tanker Size"
                : activeStep === 3
                ? "Delivery Preferences"
                : "Review & Order"}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="mb-6 rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-700 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="font-bold text-rose-800">×</button>
        </div>
      )}

      {/* Keep the map and product choices in separate steps to make the
          delivery destination unambiguous on desktop and mobile. */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT COLUMN: Map & Location Pinning */}
        <div className={activeStep === 1 ? "lg:col-span-12 space-y-4" : "hidden"}>
          <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary-600">
                  {t("Delivery Destination")}
                </span>
                <h3 className="font-display text-base font-bold text-ink">
                  {t("Search address or tap map")}
                </h3>
              </div>
              <button
                type="button"
                onClick={captureCurrentLocation}
                disabled={locationLoading}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-primary-200 bg-primary-50 px-3.5 py-2 text-xs font-semibold text-primary-700 hover:bg-primary-100 transition focus:outline-none"
              >
                <svg aria-hidden="true" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 21s7-4.5 7-11a7 7 0 1 0-14 0c0 6.5 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/></svg>
                <span>{locationLoading ? "Acquiring…" : "Use current location"}</span>
              </button>
            </div>

            {/* Address Search Bar */}
            <div className="relative mb-3">
              <input
                type="text"
                value={locationText}
                onChange={(e) => {
                  setLocationText(e.target.value);
                  setAddressId("");
                  generatedAddressId.current = null;
                }}
                placeholder={t("Search for your address or click on map...")}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 py-2.5 pl-3.5 pr-4 text-sm text-ink placeholder-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
              />
            </div>

            {locationError && (
              <p role="alert" className="mb-3 text-xs text-rose-600">
                {locationError}
              </p>
            )}

            {/* Saved addresses remain available even for a customer with an empty address book. */}
            {user?.role === "CUSTOMER" && (
              <div className="mb-3">
                <span className="text-xs font-semibold text-slate-500 block mb-1.5">Saved addresses</span>
                {addresses.length === 0 && <p className="mb-2 text-xs text-slate-500">No saved addresses yet. Add one to use it for future bookings.</p>}
                <div className="flex flex-wrap gap-2">
                  {addresses.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        setAddressId(a.id);
                        setCurrentCoords({ lat: Number(a.latitude), lng: Number(a.longitude) });
                        setLocationText(a.formattedAddress);
                        setCapacityId(a.preferredCapacityId || "");
                        setWaterTypeId(a.preferredWaterTypeId || "");
                      }}
                      className={`rounded-lg min-h-[44px] px-3.5 py-2 text-xs font-medium border transition inline-flex items-center justify-center ${
                        addressId === a.id
                          ? "border-primary-500 bg-primary-50 text-primary-700 font-bold"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      {a.label}
                    </button>
                  ))}
                  {addresses.length < MAX_SAVED_ADDRESSES && !showAddAddress && (
                    <button
                      type="button"
                      onClick={() => setShowAddAddress(true)}
                      aria-label="Add a saved address"
                      className="rounded-lg border border-dashed border-slate-300 min-h-[44px] px-3.5 py-2 text-xs font-medium text-slate-500 hover:text-primary-600 inline-flex items-center justify-center"
                    >
                      + Add address
                    </button>
                  )}
                </div>
              </div>
            )}

            {showAddAddress && (
              <div className="mb-3 p-3 rounded-xl border border-slate-200 bg-slate-50">
                <AddNewAddressForm
                  initialCoordinates={currentCoords}
                  initialAddressText={locationText.trim()}
                  onCreated={(newAddr) => {
                    setAddresses((prev) => [newAddr, ...prev]);
                    setAddressId(newAddr.id);
                    setCurrentCoords({ lat: Number(newAddr.latitude), lng: Number(newAddr.longitude) });
                    setLocationText(newAddr.formattedAddress);
                    setCapacityId(newAddr.preferredCapacityId || "");
                    setWaterTypeId(newAddr.preferredWaterTypeId || "");
                    setShowAddAddress(false);
                  }}
                  onCancel={() => setShowAddAddress(false)}
                />
              </div>
            )}

            {/* Interactive Map */}
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <LocationMapPicker
                value={currentCoords}
                onChange={(point) => {
                  setCurrentCoords(point);
                  setAddressId("");
                  generatedAddressId.current = null;
                  setLocationText("");
                  setError(null);
                  setLocationError(null);
                }}
              />
            </div>

            {/* Selected Location Pill */}
            <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-100 p-3 text-xs">
              <div className="min-w-0 flex-1 pr-2">
                  <span className="font-bold text-slate-500 block">{t("Selected location:")}</span>
                <span className="font-semibold text-ink truncate block">
                  {locationText.trim() ||
                    (currentCoords
                      ? `${currentCoords.lat.toFixed(5)}, ${currentCoords.lng.toFixed(5)}`
                      : t("No location chosen"))}
                </span>
              </div>
              {currentCoords && (
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                  {t("Pin Set")} ✓
                </span>
              )}
            </div>

            {/* Confirm this location button (Matches Mockup Panel 2) */}
            <button
              type="button"
              disabled={!currentCoords}
              onClick={() => setActiveStep(2)}
              className="mt-4 w-full rounded-xl bg-gradient-to-r from-primary-600 to-sky-600 py-3 text-sm font-bold text-white shadow-md shadow-primary-500/25 hover:from-primary-500 hover:to-sky-500 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Confirm this location →
            </button>
          </Card>
        </div>

        {activeStep > 1 && currentCoords && (
          <div className="lg:col-span-12 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-100 bg-sky-50 px-4 py-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-sky-700">Delivery location confirmed</p>
              <p className="truncate text-sm font-semibold text-slate-800">
                {locationText.trim() || `${currentCoords.lat.toFixed(5)}, ${currentCoords.lng.toFixed(5)}`}
              </p>
            </div>
            <button type="button" onClick={() => { setAvailabilityPreview(null); setActiveStep(1); }} className="min-h-[44px] rounded-lg border border-sky-200 bg-white px-3.5 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100 inline-flex items-center justify-center">
              Change location
            </button>
          </div>
        )}

        {/* Product selection follows location confirmation instead of sitting
            beside the map. */}
        <div className={activeStep > 1 ? "lg:col-span-12 space-y-4" : "hidden"}>
          <Card className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
            <h3 className="font-display text-lg font-bold text-ink">
              {t("Choose water and tanker size")}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Choose what you need. We’ll calculate the delivery window before you confirm.
            </p>

            {currentCoords && selectedPair && !optionsLoading && (
              <div className={`mt-4 rounded-xl border p-3 text-xs ${selectedPair.activeTankerCount ? "border-sky-200 bg-sky-50 text-sky-950" : "border-amber-200 bg-amber-50 text-amber-950"}`} role="status">
                {selectedPair.activeTankerCount
                  ? selectedPair.availableTankerCount
                    ? `${selectedPair.availableTankerCount} tanker${selectedPair.availableTankerCount === 1 ? " is" : "s are"} free now. We’ll check the exact delivery window before you confirm.`
                    : `All ${selectedPair.activeTankerCount} local tanker${selectedPair.activeTankerCount === 1 ? " is" : "s are"} on deliveries. You can still request one; we’ll show the estimated window before you confirm.`
                  : "No active tanker is serving this area right now. You can still submit a request; we’ll update you when a supplier accepts."}
              </div>
            )}

            {/* Water Type Tabs (Matches Mockup Panel 2 water type tabs) */}
            <div className="mt-5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500 block mb-2">
                Water Quality / Type
              </label>
              {waterTypes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                  {currentCoords
                    ? optionsLoading
                      ? "Checking nearby water options…"
                      : "No water types are configured yet. Please contact NWS support."
                    : "Please confirm a location first."}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {waterTypes.map((w) => {
                    const isSelected = waterTypeId === w.id;
                    const subtext =
                      w.name.toLowerCase().includes("drink") || w.name.toLowerCase().includes("potab")
                        ? "Safe for drinking"
                        : w.name.toLowerCase().includes("domest")
                        ? "For household use"
                        : "For construction use";

                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => setWaterTypeId(w.id)}
                        className={`flex flex-col text-left p-3 rounded-xl border transition ${
                          isSelected
                            ? "border-primary-500 bg-primary-50/70 ring-2 ring-primary-500/30"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <span className={`text-xs font-bold ${isSelected ? "text-primary-700" : "text-ink"}`}>
                          {t(w.name)}
                        </span>
                        <span className="text-[11px] text-slate-500 mt-0.5">{t(subtext)}</span>
                        {capacityId && (() => {
                          const pair = availablePairs.find((item) => item.capacityId === capacityId && item.waterTypeId === w.id);
                          return <span className="mt-1 text-[10px] text-slate-500">{!pair ? "Price not configured" : pair.activeTankerCount ? "Delivery window checked before you confirm" : "No active fleet nearby · request still accepted"}</span>;
                        })()}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Tanker Capacities List (Matches Mockup Panel 2 list with tanker illustrations) */}
            <div className="mt-6">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500 block mb-2">
                {t("Tanker Capacity")}
              </label>

              {capacities.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                  {currentCoords ? (
                    optionsLoading ? (
                      <div className="flex flex-col items-center gap-2">
                        <Spinner />
                        <span>Checking available fleet…</span>
                      </div>
                    ) : (
                      <p>No tankers available in this location right now.</p>
                    )
                  ) : (
                    <p>Pin your location on the map to view available capacities.</p>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {capacities.map((c) => {
                    const isSelected = capacityId === c.id;
                    const isPopular = c.liters === 6000;
                    const pair = availablePairs.find((item) => item.capacityId === c.id && item.waterTypeId === waterTypeId);
                    const svgImg =
                      c.liters <= 6000
                        ? "/tanker-6000.svg"
                        : c.liters <= 10000
                        ? "/tanker-10000.svg"
                        : "/tanker-15000.svg";

                    return (
                      <div
                        key={c.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setCapacityId(c.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") setCapacityId(c.id);
                        }}
                        className={`relative flex flex-col gap-3 p-3.5 rounded-xl border transition cursor-pointer sm:flex-row sm:items-center sm:justify-between ${
                          isSelected
                            ? "border-primary-500 bg-primary-50/40 ring-1 ring-primary-500 shadow-sm"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <input
                            type="radio"
                            name="tanker-capacity"
                            checked={isSelected}
                            onChange={() => setCapacityId(c.id)}
                            className="h-4 w-4 text-primary-600 focus:ring-primary-500"
                          />
                          {/* Tanker thumbnail image */}
                          <div className="relative h-12 w-16 flex-shrink-0 overflow-hidden rounded-lg bg-slate-100 border border-slate-200 p-1 sm:h-14 sm:w-20">
                            <Image
                              src={svgImg}
                              alt={`${c.label} Tanker`}
                              fill
                              className="object-contain"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display text-sm font-bold text-ink">
                                {c.label}
                              </span>
                              {isPopular && (
                                <span className="rounded-full bg-primary-100 text-primary-800 px-2 py-0.5 text-[10px] font-semibold border border-primary-200">
                                  Popular Choice
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-500 block">
                              {c.liters.toLocaleString("en-IN")} Litres capacity
                            </span>
                            <span className="block max-w-56 break-words text-[10px] text-slate-500">
                              {!pair ? "Price not configured" : pair.activeTankerCount ? "Delivery window shown before confirmation" : "No active fleet nearby · request still accepted"}
                            </span>
                          </div>
                        </div>

                        {/* Price preview */}
                        {isSelected && quote ? (
                          <div className="w-full border-t border-slate-100 pt-2 text-left sm:w-auto sm:border-0 sm:pt-0 sm:text-right">
                            <span className="text-xs text-slate-400 block line-through">
                              {quote.deliveryCharge > 0 ? `+ ₹${quote.deliveryCharge} delivery` : ""}
                            </span>
                            <span className="font-display text-base font-extrabold text-primary-600">
                              {formatCurrency(String(quote.totalAmount))}
                            </span>
                            <span className="text-[10px] text-slate-500 block">Total quote</span>
                          </div>
                        ) : (
                          <div className="w-full border-t border-slate-100 pt-2 text-left sm:w-auto sm:border-0 sm:pt-0 sm:text-right">
                            <span className="text-xs text-slate-400">Select to view</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {capacityId && waterTypeId && quote && (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="block text-xs font-bold text-ink">Number of tankers</span>
                    <span className="text-[11px] text-slate-500">Each delivery is accepted and tracked separately.</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <button type="button" aria-label="Remove one tanker" disabled={quantity <= 1} onClick={() => setQuantity((value) => Math.max(1, value - 1))} className="grid h-11 w-11 min-h-[44px] min-w-[44px] place-items-center rounded-full border border-slate-300 bg-white text-lg font-bold text-primary-700 disabled:opacity-40">−</button>
                    <span className="min-w-6 text-center font-display text-lg font-extrabold text-ink" aria-live="polite">{quantity}</span>
                    <button type="button" aria-label="Add one tanker" disabled={quantity >= 20} onClick={() => setQuantity((value) => Math.min(20, value + 1))} className="grid h-11 w-11 min-h-[44px] min-w-[44px] place-items-center rounded-full border border-slate-300 bg-white text-lg font-bold text-primary-700 disabled:opacity-40">+</button>
                  </div>
                </div>
                <p className="mt-2 text-[11px] font-semibold text-slate-600">
                  {capacityId && capacities.find((item) => item.id === capacityId)?.liters.toLocaleString("en-IN")} L × {quantity} = {((capacities.find((item) => item.id === capacityId)?.liters ?? 0) * quantity).toLocaleString("en-IN")} L · {formatCurrency(String(quote.totalAmount * quantity))} total
                </p>
              </div>
            )}

            {/* DETAILS STEP (Step 3) */}
            {activeStep >= 3 && (
              <div className="mt-6 pt-6 border-t border-slate-200 space-y-4 animate-fade-in">
                <h4 className="font-display text-sm font-bold text-ink">
                  {t("Delivery Details & Instructions")}
                </h4>

                {/* TIMING PREFERENCE: Instant vs Scheduled */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-2">
                    Delivery Timing
                  </label>
                  <div className="rounded-xl border border-primary-500/80 bg-primary-50/40 p-3.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-primary-600 font-bold">⚡</span>
                        <span className="text-xs font-bold text-ink">Instant On-Demand Dispatch</span>
                      </div>
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        Active Mode
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Dispatches immediately to nearest available suppliers. Scheduled recurring bookings are paused for early launch.
                    </p>
                  </div>
                </div>

                {timingMode === "SCHEDULE" && (
                  <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-4 space-y-4 animate-fade-in">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-sky-900">Schedule Frequency</span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { val: "EVERY_TWO_DAYS", label: "Every 2 Days", hint: "Popular for homes" },
                        { val: "DAILY", label: "Daily", hint: "Continuous supply" },
                        { val: "WEEKLY", label: "Weekly", hint: "Once a week" },
                        { val: "ONE_TIME", label: "One-Time Future", hint: "Single future date" },
                      ].map((item) => (
                        <button
                          key={item.val}
                          type="button"
                          onClick={() => setScheduleFrequency(item.val as ScheduleFrequency)}
                          className={`rounded-xl border p-2.5 min-h-[44px] text-left transition ${
                            scheduleFrequency === item.val
                              ? "border-sky-500 bg-white text-sky-900 shadow-sm ring-2 ring-sky-400"
                              : "border-slate-200 bg-white/70 text-slate-700 hover:bg-white"
                          }`}
                        >
                          <div className="text-xs font-bold">{item.label}</div>
                          <div className="text-[10px] text-slate-500">{item.hint}</div>
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          {scheduleFrequency === "ONE_TIME" ? "Delivery Date" : "Starting Date"}
                        </label>
                        <input
                          type="date"
                          value={scheduleStartDate}
                          min={new Date().toISOString().slice(0, 10)}
                          onChange={(e) => setScheduleStartDate(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-ink focus:border-sky-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Delivery Time Window
                        </label>
                        <select
                          value={scheduleDeliveryTime}
                          onChange={(e) => setScheduleDeliveryTime(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-ink focus:border-sky-500 focus:outline-none"
                        >
                          <option value="07:00">Early Morning (07:00 - 09:00)</option>
                          <option value="09:00">Morning (09:00 - 11:00)</option>
                          <option value="12:00">Noon (12:00 - 14:00)</option>
                          <option value="15:00">Afternoon (15:00 - 17:00)</option>
                          <option value="18:00">Evening (18:00 - 20:00)</option>
                        </select>
                      </div>
                    </div>

                    <p className="text-[11px] text-sky-800 leading-relaxed bg-white/80 p-2.5 rounded-xl border border-sky-100">
                      <strong>Note:</strong> Each scheduled occurrence is dispatched as its own request into the standard matching queue at the selected time. No upfront tanker reservation or lock-in; standard area rates apply.
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-2">
                    {t("Payment Method")}
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label
                      className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer text-xs font-bold transition ${
                        paymentMethod === "COD"
                          ? "border-primary-500 bg-primary-50 text-primary-700 ring-1 ring-primary-500"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      <input
                        type="radio"
                        name="payMethod"
                        checked={paymentMethod === "COD"}
                        onChange={() => setPaymentMethod("COD")}
                      />
                      <span>Cash on Delivery (COD)</span>
                    </label>
                    <label
                      className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer text-xs font-bold transition ${
                        paymentMethod === "ONLINE"
                          ? "border-primary-500 bg-primary-50 text-primary-700 ring-1 ring-primary-500"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      <input
                        type="radio"
                        name="payMethod"
                        checked={paymentMethod === "ONLINE"}
                        onChange={() => setPaymentMethod("ONLINE")}
                      />
                      <span>Direct UPI / Online</span>
                    </label>
                  </div>
                  {paymentMethod === "ONLINE" && (
                    <p className="mt-1.5 text-[11px] text-slate-500">{ONLINE_PAYMENT_NOTE}</p>
                  )}
                </div>
                <div>
                  <label htmlFor="customer-delivery-note" className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Delivery note for supplier <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <textarea
                    id="customer-delivery-note"
                    value={customerNote}
                    onChange={(event) => setCustomerNote(event.target.value.slice(0, 1000))}
                    maxLength={1000}
                    rows={3}
                    placeholder="Gate, access, or delivery instructions"
                    className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-ink placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                  />
                  <p className="mt-1 text-right text-[11px] text-slate-400">{customerNote.length}/1000</p>
                </div>
              </div>
            )}

            {/* Step 4: Estimated Delivery Window Card */}
            {activeStep === 4 && (
              <div
                ref={confirmEstimateRef}
                className="mt-6 rounded-2xl border border-sky-300 bg-gradient-to-br from-sky-50 via-white to-sky-50/50 p-4 sm:p-5 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2 border-b border-sky-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-primary-600 font-bold">⏱</span>
                    <h4
                      ref={confirmHeadingRef}
                      tabIndex={-1}
                      className="font-display text-sm font-bold text-ink outline-none"
                    >
                      {t("Estimated Delivery Window")}
                    </h4>
                  </div>
                  {availabilityPreview?.availability.known && availabilityPreview.availability.slots?.[0] && (
                    <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      Calculated
                    </span>
                  )}
                </div>

                {availabilityPreview ? (
                  <div className="mt-3 space-y-2 text-xs">
                    {availabilityPreview.availability.capacityWindow && (
                      <p className="text-[11px] text-slate-600">
                        {availabilityPreview.availability.capacityWindow.activeTankers} active {availabilityPreview.availability.capacityWindow.tankerCapacityLiters.toLocaleString()} L tankers · {availabilityPreview.availability.capacityWindow.committed} of {availabilityPreview.availability.capacityWindow.total} delivery slots committed · {availabilityPreview.availability.capacityWindow.remaining} remaining in {availabilityPreview.availability.capacityWindow.planningWindowDays} days.
                      </p>
                    )}
                    {availabilityPreview.availability.known && availabilityPreview.availability.slots?.[0] ? (
                      <div>
                        <p className="text-[11px] font-semibold text-slate-600">Approximate arrival</p>
                        <p className="font-display text-xl font-semibold tabular-nums text-primary-700">
                          {formatEstimatedArrival(availabilityPreview.availability.slots[0].earliest, availabilityPreview.availability.slots[0].latest)}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500">Estimated window: {formatDeliveryWindow(availabilityPreview.availability.slots[0].earliest, availabilityPreview.availability.slots[0].latest)}</p>
                        <p className="mt-1 text-slate-600">
                          {availabilityPreview.availability.firstCycleQuantity >= quantity
                            ? "Nearby tanker capacity is available."
                            : "Estimate includes earlier bookings."}
                        </p>
                        {availabilityPreview.availability.slots.length > 1 && (
                          <p className="mt-1 text-[11px] text-slate-500 font-medium">
                            {availabilityPreview.availability.slots.length} delivery cycles scheduled for this order.
                          </p>
                        )}
                      </div>
                    ) : (
                      <div>
                        <p className="font-display text-base font-bold text-slate-800">
                          {availabilityPreview.availability.capacityWindow?.allowed === false ? "Delivery window is full" : "Queue Dispatch Mode"}
                        </p>
                        <p className="mt-1 text-slate-600">
                          {availabilityPreview.availability.reason ?? "No active tanker is currently serving this area."}{availabilityPreview.availability.capacityWindow?.allowed !== false ? " Your request will broadcast to suppliers immediately upon confirmation." : ""}
                        </p>
                      </div>
                    )}
                  </div>
                ) : availabilityError ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <p role="alert" className="min-w-0 flex-1 text-rose-700">{availabilityError}</p>
                    <button type="button" onClick={() => setEstimateRetryKey((key) => key + 1)} className="min-h-[40px] shrink-0 rounded-lg border border-slate-200 px-3 font-medium text-slate-700 hover:bg-slate-50">Retry estimate</button>
                  </div>
                ) : (
                  <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                    <Spinner />
                    <span>Calculating real-time operational delivery window…</span>
                  </div>
                )}
              </div>
            )}

            {/* CONFIRM QUOTE BREAKDOWN (Step 4) */}
            {quote && (
              <div className="mt-6 rounded-xl border border-slate-200 bg-slate-900 p-4 text-white shadow-sm">
                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 text-xs pb-2 border-b border-white/10">
                  <span className="min-w-0 break-words text-slate-300">
                    {quote.capacityLabel} · {quote.waterTypeName}
                  </span>
                  <span className="min-w-0 break-words text-right font-semibold tabular-nums text-white">
                    {formatCurrency(String(quote.tankerPrice))}
                  </span>
                </div>
                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 text-xs py-1.5 border-b border-white/10 text-slate-300">
                  <span>Delivery Charge</span>
                  <span className="break-words text-right tabular-nums">{formatCurrency(String(quote.deliveryCharge))}</span>
                </div>
                <div className="flex items-center justify-between text-xs py-1.5 border-b border-white/10 text-slate-300">
                  <span>Quantity</span>
                  <span>{quantity} tanker{quantity === 1 ? "" : "s"}</span>
                </div>
                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 font-display text-base font-extrabold pt-2">
                  <span className="text-white">{t("Total Amount")}</span>
                  <span className="min-w-0 break-words text-right tabular-nums text-sky-300 font-bold">
                    {formatCurrency(String(quote.totalAmount * quantity))}
                  </span>
                </div>
              </div>
            )}

            {quoteError && (
              <p role="alert" className="mt-3 text-xs text-rose-600">
                {quoteError}
              </p>
            )}

            {/* Action Buttons (Matches Mockup Panel 2 Back / Next / Confirm) */}
            <div className="mt-6 hidden items-center justify-between gap-3 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setActiveStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3) : 1))}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 px-5 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 transition"
              >
                Back
              </button>

              {activeStep < 4 ? (
                <button
                  type="button"
                  disabled={!currentCoords || !capacityId || !waterTypeId || (Boolean(user) && (!quote || !selectedPairPriced))}
                  onClick={() => {
                    if (!user) {
                      continueFromSelection();
                      return;
                    }
                    setActiveStep((prev) => ((prev + 1) as 2 | 3 | 4));
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-primary-600 hover:bg-primary-700 px-6 py-2.5 text-xs font-bold text-white shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {user ? t("Next Step →") : t("Sign in to continue")}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting || !currentCoords || !capacityId || !waterTypeId || !quote || !selectedPairPriced}
                  onClick={handleFinalSubmit}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-7 py-3 text-sm font-bold text-white shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submitting && <Spinner />}
                  <span>{timingMode === "SCHEDULE" ? "Confirm & Schedule Deliveries" : "Review delivery window"}</span>
                </button>
              )}
            </div>
          </Card>
        </div>
      </div>

      {estimateDialogOpen && (
        <div className="fixed inset-0 z-[1000] flex items-end justify-center overflow-hidden overscroll-none bg-slate-950/50 p-0 sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) editRequest(); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="delivery-window-title" onKeyDown={(event) => { if (event.key === "Escape" && !submitting) editRequest(); }} className="my-auto flex h-[82dvh] max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:h-[min(82dvh,34rem)] sm:rounded-2xl">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5">
              <div className="min-w-0">
                <h2 id="delivery-window-title" tabIndex={-1} className="font-display text-lg font-semibold text-ink outline-none">Estimated delivery</h2>
                <p className="mt-0.5 text-xs text-slate-500">Based on nearby tankers and earlier bookings</p>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                disabled={submitting}
                data-native-back-close
                onClick={editRequest}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 transition"
              >
                ×
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 [touch-action:pan-y] [-webkit-overflow-scrolling:touch] sm:px-5">
              <div className="flex min-w-0 items-start justify-between gap-3 text-sm">
                <p className="min-w-0 break-words font-medium text-ink">{quote?.capacityLabel} · {quote?.waterTypeName} × {quantity}</p>
                <p className="shrink-0 font-semibold tabular-nums text-ink">{quote ? formatCurrency(String(quote.totalAmount * quantity)) : "—"}</p>
              </div>
              <p className="truncate text-xs text-slate-500" title={locationText}>{locationText.trim() || "Pinned delivery location"}</p>

              {availabilityPreview?.availability.known ? (
                <div className="rounded-xl bg-sky-50 px-4 py-3.5 text-sky-950">
                  <p className="text-xs font-medium text-sky-800">{availabilityPreview.availability.firstCycleQuantity >= quantity ? "Estimated arrival" : "Estimated after earlier bookings"}</p>
                  <ul className="mt-1.5 space-y-2">
                    {availabilityPreview.availability.slots?.map((slot) => (
                      <li key={slot.deliveryNumber} className="space-y-1">
                        {quantity > 1 && <span className="block text-xs font-medium text-sky-800">Delivery {slot.deliveryNumber}</span>}
                        <span className="block font-display text-xl font-semibold tabular-nums text-sky-950">{formatEstimatedArrival(slot.earliest, slot.latest)}</span>
                        <span className="block text-xs text-sky-800">Estimated window: {formatDeliveryWindow(slot.earliest, slot.latest)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : availabilityPreview ? (
                <div className="rounded-xl bg-amber-50 px-4 py-3.5 text-sm text-amber-950">
                  <p className="font-semibold">{availabilityPreview.availability.capacityWindow?.allowed === false ? "Delivery capacity is full" : "No reliable time window is available yet."}</p>
                  <p className="mt-1 text-xs leading-relaxed text-amber-900">{availabilityPreview.availability.reason ?? "No active tanker is currently serving this area."}{availabilityPreview.availability.capacityWindow?.allowed !== false ? " You can still send the request to nearby suppliers." : ""}</p>
                </div>
              ) : availabilityError || error ? (
                <div className="rounded-xl bg-amber-50 px-4 py-3.5 text-sm text-amber-950">
                  <p className="font-semibold">We couldn’t calculate the delivery estimate.</p>
                  <p role="alert" className="mt-1 text-xs leading-relaxed text-amber-900">{availabilityError ?? error}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setAvailabilityError(null);
                      setEstimateRetryKey((key) => key + 1);
                    }}
                    className="mt-3 inline-flex min-h-[44px] items-center rounded-lg border border-amber-300 px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                  >
                    Retry estimate
                  </button>
                </div>
              ) : (
                <div className="flex min-h-24 items-center justify-center gap-2 rounded-xl bg-slate-50 px-4 py-6 text-sm text-slate-600" role="status" aria-live="polite">
                  <Spinner />
                  <span>Calculating the delivery estimate…</span>
                </div>
              )}

              <p className="text-xs leading-relaxed text-slate-500">This is an estimate. The supplier confirms the delivery after accepting your request.</p>
              {error && <p role="alert" className="rounded-lg bg-rose-50 p-2.5 text-xs text-rose-700">{error}</p>}
            </div>
            <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-200 bg-white px-4 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="flex items-center justify-between gap-2 sm:justify-start">
                  <button type="button" disabled={submitting} onClick={cancelBookingDraft} className="min-h-[44px] rounded-lg px-3 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50">Cancel booking</button>
                  <button type="button" disabled={submitting} onClick={editRequest} className="min-h-[44px] rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Edit details</button>
                </div>
                <button type="button" disabled={submitting || availabilityPreview?.availability.capacityWindow?.allowed === false} onClick={handleFinalSubmit} className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">
                  {submitting && <Spinner />}{submitting ? t("Sending request…") : availabilityPreview?.availability.capacityWindow?.allowed === false ? "Window Full" : quantity === 1 ? t("Confirm Request") : `${t("Confirm")} ${quantity} ${t("Requests")}`}
                </button>
            </div>
          </section>
        </div>
      )}
      {/* Fixed action panel stays visible over the map and across app viewports. */}
      <div
        className="fixed inset-x-0 bottom-0 z-[900] border-t border-slate-200 bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur-md"
        role="region"
        aria-label="Booking action panel"
      >
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            {quote ? (
              <div>
                <span className="block font-display text-base font-extrabold text-ink leading-tight">
                  {formatCurrency(String(quote.totalAmount * quantity))}
                </span>
                <span className="block text-[11px] text-slate-500 truncate">
                  {quote.capacityLabel} · {quantity} tanker{quantity === 1 ? "" : "s"}
                </span>
              </div>
            ) : (
              <div>
                <span className="block text-xs font-bold text-slate-700">Step {activeStep} of 4</span>
                <span className="block text-[11px] text-slate-500 truncate">
                  {activeStep === 1 ? t("Select location") : activeStep === 2 ? t("Select tanker") : activeStep === 3 ? t("Payment method") : t("Confirm")}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeStep > 1 && (
              <button
                type="button"
                onClick={() => setActiveStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3) : 1))}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
              >
                Back
              </button>
            )}

            {activeStep === 1 ? (
              <button
                type="button"
                disabled={!currentCoords}
                onClick={() => setActiveStep(2)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-gradient-to-r from-primary-600 to-sky-600 px-4 text-xs font-bold text-white shadow-sm hover:from-primary-500 hover:to-sky-500 transition disabled:opacity-50"
              >
                Confirm location →
              </button>
            ) : activeStep < 4 ? (
              <button
                type="button"
                disabled={!currentCoords || !capacityId || !waterTypeId || (Boolean(user) && (!quote || !selectedPairPriced))}
                onClick={() => {
                  if (!user) {
                    continueFromSelection();
                    return;
                  }
                  setActiveStep((prev) => ((prev + 1) as 2 | 3 | 4));
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary-600 hover:bg-primary-700 px-4 text-xs font-bold text-white shadow-sm transition disabled:opacity-50"
              >
                {user ? t("Next Step →") : t("Sign in to continue")}
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting || !currentCoords || !capacityId || !waterTypeId || !quote || !selectedPairPriced}
                onClick={handleFinalSubmit}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 text-xs font-bold text-white shadow-sm transition disabled:opacity-50"
              >
                {submitting && <Spinner />}
                <span>{timingMode === "SCHEDULE" ? "Confirm" : "Confirm Request"}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RequestTankerPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-24">
          <Spinner />
        </div>
      }
    >
      <RequestTankerPageContent />
    </Suspense>
  );
}





