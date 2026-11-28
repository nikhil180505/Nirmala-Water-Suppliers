import Image from "next/image";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import type { Tanker } from "@/types/tanker";
import { formatCurrency } from "@/utils/decimal";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

export function TankerCard({ tanker }: { tanker: Tanker }) {
  const { user } = useAuth();
  const primaryPhoto = tanker.tankerPhotos.find((p) => p.isPrimary) ?? tanker.tankerPhotos[0];
  const svgImg =
    tanker.capacity.liters <= 6000
      ? "/tanker-6000.svg"
      : tanker.capacity.liters <= 10000
      ? "/tanker-10000.svg"
      : "/tanker-15000.svg";

  return (
    <Card className="h-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-primary-400 hover:shadow-xl flex flex-col justify-between group">
      <Link href={`/tankers/${tanker.id}`} className="block">
        {/* Tanker Image Showcase */}
        <div className="relative aspect-[16/10] w-full bg-slate-100 border-b border-slate-100 overflow-hidden">
          {primaryPhoto ? (
            <Image
              src={primaryPhoto.photoUrl}
              alt={`${tanker.capacity.label} water tanker`}
              fill
              className="object-cover transition-transform duration-300 group-hover:scale-105"
              sizes="(min-width: 768px) 33vw, 100vw"
            />
          ) : (
            <Image
              src={svgImg}
              alt={`${tanker.capacity.label} water tanker`}
              fill
              className="object-contain p-3 transition-transform duration-300 group-hover:scale-105"
            />
          )}

          <div className="absolute top-2.5 right-2.5">
            <Badge tone="neutral" className="bg-white/90 text-slate-800 backdrop-blur-md shadow-sm font-semibold">
              {tanker.waterType.name}
            </Badge>
          </div>
        </div>

        <div className="p-4 space-y-2">
          <div className="grid min-w-0 gap-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-2">
            <h3 className="min-w-0 break-words font-display text-base font-extrabold text-ink group-hover:text-primary-600 transition-colors">
              {tanker.capacity.label}
            </h3>
            <span className="min-w-0 break-words text-left font-display text-base font-black tabular-nums text-primary-600 sm:text-right">
              {formatCurrency(tanker.price)}
            </span>
          </div>

          <p className="text-xs text-slate-500 font-medium">
            Supplier: <span className="font-semibold text-ink">{tanker.supplier.businessName}</span>
          </p>

          <span className="font-mono text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 inline-block">
            {tanker.registrationNumber}
          </span>
        </div>
      </Link>

      <div className="px-4 pb-4 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
        <Link
          href={`/tankers/${tanker.id}`}
          className="font-medium text-slate-500 hover:text-primary-600 py-1.5 px-2 rounded-lg hover:bg-slate-50 transition"
        >
          Details
        </Link>
        {(!user || user.role === "CUSTOMER") && (
          <Link
            href={`/book/${tanker.id}`}
            className="rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-bold py-1.5 px-3 shadow-sm hover:shadow transition"
          >
            Book Now →
          </Link>
        )}
      </div>
    </Card>
  );
}
