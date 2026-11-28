"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { tankerService } from "@/services/tankerService";
import { addressService } from "@/services/addressService";
import { orderService } from "@/services/orderService";
import { ApiError } from "@/services/apiClient";
import type { Tanker, TankerPricingQuote } from "@/types/tanker";
import type { Address } from "@/types/address";
import { formatCurrency } from "@/utils/decimal";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { AddNewAddressForm } from "@/features/addresses/components/AddNewAddressForm";
import { MAX_SAVED_ADDRESSES, addressLimitMessage } from "@/utils/addressLimits";
import LocationMapPicker from "@/features/location/LocationMapPicker";

export default function BookTankerPage() {
  const params = useParams<{ tankerId: string }>();
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();

  const [tanker, setTanker] = useState<Tanker | null>(null);
  const [quote, setQuote] = useState<TankerPricingQuote | null>(null);
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [customerNote, setCustomerNote] = useState("");
  const [showAddAddress, setShowAddAddress] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace(`/login?redirect=/book/${params.tankerId}#credentials`);
      return;
    }
    if (!authLoading && user && user.role !== "CUSTOMER") {
      router.replace(user.role === "SUPPLIER" ? "/supplier" : "/admin");
    }
  }, [authLoading, user, router, params.tankerId]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    Promise.all([tankerService.getById(params.tankerId), addressService.getMine()])
      .then(async ([tankerResult, addressList]) => {
        let currentQuote: TankerPricingQuote;
        try {
          currentQuote = await tankerService.getPricingQuote(tankerResult.capacityId, tankerResult.waterTypeId);
          if (!currentQuote.tankerPrice && Number(tankerResult.price) > 0) {
            currentQuote.tankerPrice = Number(tankerResult.price);
            currentQuote.totalAmount = Number(tankerResult.price) + (currentQuote.deliveryCharge || 0);
          }
        } catch {
          currentQuote = {
            pricingRuleId: "",
            capacityId: tankerResult.capacityId,
            capacityLabel: tankerResult.capacity?.label ?? "",
            waterTypeId: tankerResult.waterTypeId,
            waterTypeName: tankerResult.waterType?.name ?? "",
            tankerPrice: Number(tankerResult.price) || 0,
            deliveryCharge: 0,
            totalAmount: Number(tankerResult.price) || 0,
          };
        }
        if (cancelled) return;
        setTanker(tankerResult);
        setQuote(currentQuote);
        setAddresses(addressList);
        const defaultAddress = addressList.find((a) => a.isDefault) ?? addressList[0];
        if (defaultAddress) {
          setSelectedAddressId(defaultAddress.id);
        } else {
          setShowAddAddress(true);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof ApiError ? err.message : "Unable to load booking details.");
      });

    return () => {
      cancelled = true;
    };
  }, [user, params.tankerId]);

  function handleAddressCreated(address: Address) {
    setAddresses((prev) => [address, ...(prev ?? [])]);
    setSelectedAddressId(address.id);
    setShowAddAddress(false);
  }

  async function handleConfirm() {
    if (!selectedAddressId) return;
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const order = await orderService.create({
        tankerId: params.tankerId,
        addressId: selectedAddressId,
        customerNote: customerNote.trim() || undefined,
      });
      router.push(`/orders/${order.id}`);
    } catch (err) {
      setSubmitError(
        err instanceof ApiError ? err.message : "Could not place this order. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (authLoading || !user) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 text-center text-sm text-status-danger">
        {loadError}
      </div>
    );
  }

  if (authLoading || !user || user.role !== "CUSTOMER" || !tanker || !addresses || !quote) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }

  const selectedAddress = addresses.find((address) => address.id === selectedAddressId) ?? null;
  const svgImg =
    tanker.capacity.liters <= 6000
      ? "/tanker-6000.svg"
      : tanker.capacity.liters <= 10000
      ? "/tanker-10000.svg"
      : "/tanker-15000.svg";

  return (
    <div className="mx-auto max-w-4xl px-4 pt-8 pb-28 sm:px-6 sm:pb-8 lg:px-8 space-y-6">
      <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
        <Link
          href={`/tankers/${tanker.id}`}
          className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-primary-600 transition"
        >
          ←
        </Link>
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-primary-600 block">
            Direct Booking
          </span>
          <h1 className="mt-0.5 font-display text-2xl sm:text-3xl font-extrabold text-ink">
            Confirm Your Tanker Delivery
          </h1>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Tanker Summary & Quote */}
        <div className="lg:col-span-5 space-y-4">
          <Card className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
              <Image
                src={svgImg}
                alt={tanker.capacity.label}
                fill
                className="object-contain p-2"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <h3 className="font-display font-extrabold text-lg text-ink">
                  {tanker.capacity.label} Tanker
                </h3>
                <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                  {tanker.registrationNumber}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {tanker.waterType.name} · {tanker.supplier.businessName}
              </p>
            </div>

            {/* Price breakdown */}
            <div className="rounded-xl bg-slate-50 p-4 border border-slate-200 text-xs space-y-2">
              <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-slate-600">
                <span>Tanker Price</span>
                <span className="break-words text-right font-bold text-ink">{formatCurrency(String(quote.tankerPrice))}</span>
              </div>
              <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-slate-600">
                <span>Delivery Charge</span>
                <span className="break-words text-right font-bold text-ink">{formatCurrency(String(quote.deliveryCharge))}</span>
              </div>
              <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-t border-slate-200 pt-2 font-display text-base font-extrabold text-ink">
                <span>Total Amount</span>
                <span className="break-words text-right text-primary-600">{formatCurrency(String(quote.totalAmount))}</span>
              </div>
            </div>

            <p className="text-[11px] text-slate-400">
              Payment mode: Cash on Delivery / Direct UPI to supplier upon arrival.
            </p>
          </Card>
        </div>

        {/* Right Column: Address & Notes */}
        <div className="lg:col-span-7 space-y-4">
          <Card className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
            <div>
              <h3 className="font-display text-base font-bold text-ink mb-1">
                Select Delivery Address
              </h3>
              <p className="text-xs text-slate-500">
                Choose the location where the tanker should arrive.
              </p>

              {addresses.length > 0 && (
                <div className="mt-3 space-y-2">
                  {addresses.map((address) => (
                    <label
                      key={address.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-xs transition ${
                        selectedAddressId === address.id
                          ? "border-primary-500 bg-primary-50/70 ring-1 ring-primary-500"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <input
                        type="radio"
                        name="deliveryAddress"
                        className="mt-0.5 text-primary-600 focus:ring-primary-500"
                        checked={selectedAddressId === address.id}
                        onChange={() => setSelectedAddressId(address.id)}
                      />
                      <div>
                        <span className="font-bold text-ink block">{address.label}</span>
                        <span className="text-slate-600 block mt-0.5">{address.formattedAddress}</span>
                        {address.landmark && (
                          <span className="text-slate-400 block text-[11px]">Near: {address.landmark}</span>
                        )}
                      </div>
                    </label>
                  ))}
                </div>
              )}

              {showAddAddress ? (
                <div className="mt-3 p-3 rounded-xl border border-slate-200 bg-slate-50">
                  <AddNewAddressForm
                    onCreated={handleAddressCreated}
                    onCancel={() => setShowAddAddress(false)}
                  />
                </div>
              ) : addresses.length < MAX_SAVED_ADDRESSES ? (
                <button
                  type="button"
                  onClick={() => setShowAddAddress(true)}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-primary-600 hover:border-primary-400"
                >
                  <span>+ Add New Address</span>
                </button>
              ) : (
                <p className="mt-2 text-xs text-slate-400">{addressLimitMessage()}</p>
              )}
            </div>

            <div>
              <label htmlFor="direct-order-note" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Delivery note for supplier <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <textarea
                id="direct-order-note"
                value={customerNote}
                onChange={(event) => setCustomerNote(event.target.value.slice(0, 1000))}
                maxLength={1000}
                rows={3}
                placeholder="Gate, access, or delivery instructions"
                className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-ink placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
              />
              <p className="mt-1 text-right text-[11px] text-slate-400">{customerNote.length}/1000</p>
            </div>

            {/* Destination Pin Map Preview */}
            {selectedAddress && (
              <div>
                <span className="text-xs font-bold text-slate-600 block mb-1">
                  Destination Coordinates
                </span>
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <LocationMapPicker
                    value={{ lat: Number(selectedAddress.latitude), lng: Number(selectedAddress.longitude) }}
                    onChange={() => undefined}
                    interactive={false}
                  />
                </div>
              </div>
            )}

            {submitError && (
              <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                {submitError}
              </div>
            )}

            <button
              type="button"
              disabled={!selectedAddressId || !quote || isSubmitting}
              onClick={handleConfirm}
              className="w-full rounded-xl bg-gradient-to-r from-primary-600 to-sky-600 py-3 text-sm font-bold text-white shadow-md shadow-primary-500/25 hover:from-primary-500 hover:to-sky-500 transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {isSubmitting && <Spinner />}
              <span>Confirm & Dispatch Tanker</span>
            </button>
          </Card>
        </div>
      </div>
      {/* Mobile Sticky Bottom Action Panel */}
      <div
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] sm:hidden pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        role="region"
        aria-label="Direct booking action panel"
      >
        <div className="flex items-center justify-between gap-3 max-w-md mx-auto">
          <div className="min-w-0 flex-1">
            <span className="block font-display text-base font-extrabold text-ink leading-tight">
              {formatCurrency(String(quote.totalAmount))}
            </span>
            <span className="block text-[11px] text-slate-500 truncate">
              {tanker.capacity.label} · {tanker.waterType.name}
            </span>
          </div>
          <button
            type="button"
            disabled={!selectedAddressId || !quote || isSubmitting}
            onClick={handleConfirm}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-primary-600 to-sky-600 px-5 text-xs font-bold text-white shadow-sm hover:from-primary-500 hover:to-sky-500 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting && <Spinner />}
            <span>Confirm & Dispatch</span>
          </button>
        </div>
      </div>
    </div>
  );
}
