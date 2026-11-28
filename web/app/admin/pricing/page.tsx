"use client";

import { useEffect, useState, type FormEvent } from "react";
import { tankerService } from "@/services/tankerService";
import { ApiError } from "@/services/apiClient";
import type { TankerCapacity, TankerPricingRule, WaterType } from "@/types/tanker";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { formatCurrency } from "@/utils/decimal";
import { notify } from "@/components/ui/ToastViewport";

export default function AdminPricingPage() {
  const [rules, setRules] = useState<TankerPricingRule[] | null>(null);
  const [capacities, setCapacities] = useState<TankerCapacity[]>([]);
  const [waterTypes, setWaterTypes] = useState<WaterType[]>([]);
  const [capacityId, setCapacityId] = useState("");
  const [waterTypeId, setWaterTypeId] = useState("");
  const [tankerPrice, setTankerPrice] = useState("");
  const [deliveryCharge, setDeliveryCharge] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [newCapacityLiters, setNewCapacityLiters] = useState("");
  const [newWaterType, setNewWaterType] = useState("");
  const [catalogSaving, setCatalogSaving] = useState(false);

  async function load() {
    const [pricingRules, allCapacities, allWaterTypes] = await Promise.all([
      tankerService.listPricingRules(),
      tankerService.getCapacities(),
      tankerService.getWaterTypes(),
    ]);
    setRules(pricingRules);
    setCapacities(allCapacities.filter((capacity) => capacity.isActive));
    setWaterTypes(allWaterTypes.filter((waterType) => waterType.isActive));
  }

  useEffect(() => {
    load().catch((err) => setError(err instanceof ApiError ? err.message : "Unable to load pricing rules."));
  }, []);

  async function createRule(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await tankerService.createPricingRule({
        capacityId,
        waterTypeId,
        tankerPrice: Number(tankerPrice),
        deliveryCharge: Number(deliveryCharge),
      });
      notify("Pricing Rule Created", "success", "The rule is now active across the platform");
      setTankerPrice("");
      setDeliveryCharge("0");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save the price.");
    } finally {
      setSaving(false);
    }
  }

  async function createCapacity(event: FormEvent) {
    event.preventDefault();
    const liters = Number(newCapacityLiters);
    if (!Number.isInteger(liters) || liters <= 0) return;
    setCatalogSaving(true);
    setError(null);
    try {
      await tankerService.createCapacity({ liters, label: `${liters.toLocaleString("en-IN")} L` });
      notify("Capacity Added", "success", `${liters.toLocaleString("en-IN")} Litres added to fleet choices`);
      setNewCapacityLiters("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add this capacity.");
    } finally {
      setCatalogSaving(false);
    }
  }

  async function createWaterType(event: FormEvent) {
    event.preventDefault();
    const name = newWaterType.trim();
    if (!name) return;
    setCatalogSaving(true);
    setError(null);
    try {
      await tankerService.createWaterType({ name });
      notify("Water Type Added", "success", `${name} is now available for quotation`);
      setNewWaterType("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add this water type.");
    } finally {
      setCatalogSaving(false);
    }
  }

  async function updateRule(
    rule: TankerPricingRule,
    values: { tankerPrice?: string; deliveryCharge?: string; isActive?: boolean }
  ) {
    setBusyRuleId(rule.id);
    setError(null);
    try {
      await tankerService.updatePricingRule(rule.id, {
        ...(values.tankerPrice !== undefined ? { tankerPrice: Number(values.tankerPrice) } : {}),
        ...(values.deliveryCharge !== undefined ? { deliveryCharge: Number(values.deliveryCharge) } : {}),
        ...(values.isActive !== undefined ? { isActive: values.isActive } : {}),
      });
      notify("Pricing Updated", "success", `${rule.capacity.label} · ${rule.waterType.name}`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update this price.");
    } finally {
      setBusyRuleId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink">
          Marketplace Pricing & Standards
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Customers are quoted standardized platform rates per capacity and water grade.
        </p>
      </div>

      {error && <p className="text-xs text-rose-600">{error}</p>}

      {/* Grid: Create Capacity / Create Water Type */}
      <div className="grid gap-5 md:grid-cols-2">
        <Card className="p-5 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-3">
          <h3 className="font-display text-sm font-bold text-ink uppercase tracking-wider">
            + Add Tanker Capacity Size
          </h3>
          <form onSubmit={createCapacity} className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">
                Capacity Volume (in Litres)
              </label>
              <input
                type="number"
                required
                min="1"
                step="1"
                value={newCapacityLiters}
                onChange={(e) => setNewCapacityLiters(e.target.value)}
                placeholder="e.g. 12000"
                className="w-full rounded-xl border border-slate-300 py-2 px-3 text-xs text-ink focus:border-primary-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={catalogSaving || !newCapacityLiters}
              className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700 transition disabled:opacity-50"
            >
              {catalogSaving ? "Adding…" : "Add Capacity"}
            </button>
            <p className="text-[11px] text-slate-400">
              Active: {capacities.map((item) => item.label).join(", ") || "None"}
            </p>
          </form>
        </Card>

        <Card className="p-5 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-3">
          <h3 className="font-display text-sm font-bold text-ink uppercase tracking-wider">
            + Add Water Quality Standard
          </h3>
          <form onSubmit={createWaterType} className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">
                Water Standard Name
              </label>
              <input
                type="text"
                required
                minLength={1}
                maxLength={50}
                value={newWaterType}
                onChange={(e) => setNewWaterType(e.target.value)}
                placeholder="e.g. Construction / RO Purified"
                className="w-full rounded-xl border border-slate-300 py-2 px-3 text-xs text-ink focus:border-primary-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={catalogSaving || !newWaterType.trim()}
              className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700 transition disabled:opacity-50"
            >
              {catalogSaving ? "Adding…" : "Add Water Type"}
            </button>
            <p className="text-[11px] text-slate-400">
              Active: {waterTypes.map((item) => item.name).join(", ") || "None"}
            </p>
          </form>
        </Card>
      </div>

      {/* Add New Price Rule Card */}
      <Card className="p-6 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-4">
        <h3 className="font-display text-base font-bold text-ink">
          Configure New Pricing Rule
        </h3>
        <form onSubmit={createRule} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Capacity</label>
            <select
              required
              value={capacityId}
              onChange={(e) => setCapacityId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 py-2 px-3 text-xs text-ink focus:border-primary-500 focus:outline-none"
            >
              <option value="">Select Capacity</option>
              {capacities.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Water Type</label>
            <select
              required
              value={waterTypeId}
              onChange={(e) => setWaterTypeId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 py-2 px-3 text-xs text-ink focus:border-primary-500 focus:outline-none"
            >
              <option value="">Select Type</option>
              {waterTypes.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Tanker Price (₹)</label>
            <input
              required
              min="0.01"
              step="0.01"
              type="number"
              value={tankerPrice}
              onChange={(e) => setTankerPrice(e.target.value)}
              className="w-full rounded-xl border border-slate-300 py-2 px-3 text-xs font-bold text-ink focus:border-primary-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Delivery Charge (₹)</label>
            <input
              required
              min="0"
              step="0.01"
              type="number"
              value={deliveryCharge}
              onChange={(e) => setDeliveryCharge(e.target.value)}
              className="w-full rounded-xl border border-slate-300 py-2 px-3 text-xs font-bold text-ink focus:border-primary-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4 pt-2">
            <button
              type="submit"
              disabled={saving || !capacityId || !waterTypeId || !tankerPrice}
              className="rounded-xl bg-gradient-to-r from-primary-600 to-sky-600 px-6 py-2.5 text-xs font-bold text-white shadow-md shadow-primary-500/25 transition disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save New Rule"}
            </button>
          </div>
        </form>
      </Card>

      {/* Active Rules List */}
      <div className="space-y-3">
        <h3 className="font-display text-sm font-bold text-ink uppercase tracking-wider">
          Configured Rules ({rules?.length ?? 0})
        </h3>

        {rules === null && (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        )}

        {rules?.length === 0 && (
          <p className="p-8 text-center text-xs text-slate-400 border border-dashed rounded-xl">
            No pricing rules configured yet.
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {rules?.map((rule) => (
            <PriceRuleCard
              key={rule.id}
              rule={rule}
              busy={busyRuleId === rule.id}
              onSave={updateRule}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function PriceRuleCard({
  rule,
  busy,
  onSave,
}: {
  rule: TankerPricingRule;
  busy: boolean;
  onSave: (rule: TankerPricingRule, values: { tankerPrice?: string; deliveryCharge?: string; isActive?: boolean }) => Promise<void>;
}) {
  const [price, setPrice] = useState(String(rule.tankerPrice));
  const [fee, setFee] = useState(String(rule.deliveryCharge));

  useEffect(() => {
    setPrice(String(rule.tankerPrice));
    setFee(String(rule.deliveryCharge));
  }, [rule.tankerPrice, rule.deliveryCharge]);

  return (
    <Card className="p-5 rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div>
            <h4 className="font-display font-extrabold text-sm text-ink">
              {rule.capacity.label} · {rule.waterType.name}
            </h4>
            <span className="text-[10px] text-slate-400">
              Updated {new Date(rule.updatedAt).toLocaleDateString("en-IN")}
            </span>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => onSave(rule, { isActive: !rule.isActive })}
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border transition ${
              rule.isActive
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-slate-300 bg-slate-100 text-slate-500"
            }`}
          >
            {rule.isActive ? "Active" : "Inactive"}
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="text-[11px] font-semibold text-slate-500 block mb-1">Tanker Price (₹)</label>
            <input
              type="number"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full rounded-lg border border-slate-200 p-1.5 font-bold text-ink"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-500 block mb-1">Delivery Fee (₹)</label>
            <input
              type="number"
              step="0.01"
              value={fee}
              onChange={(e) => setFee(e.target.value)}
              className="w-full rounded-lg border border-slate-200 p-1.5 font-bold text-ink"
            />
          </div>
        </div>

        <p className="mt-2 text-xs font-semibold text-slate-600">
          Total Customer Quote: <span className="font-extrabold text-primary-600">{formatCurrency(String(Number(price || 0) + Number(fee || 0)))}</span>
        </p>
      </div>

      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-end">
        <button
          type="button"
          disabled={busy}
          onClick={() => onSave(rule, { tankerPrice: price, deliveryCharge: fee })}
          className="rounded-lg bg-primary-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-primary-700 transition disabled:opacity-50"
        >
          {busy ? "Saving…" : "Update Price"}
        </button>
      </div>
    </Card>
  );
}
