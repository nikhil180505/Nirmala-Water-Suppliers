// Mirrors backend/prisma/schema.prisma's TankerStatus enum.
export type TankerStatus = "PENDING_APPROVAL" | "ACTIVE" | "INACTIVE" | "REJECTED" | "RETIRED";

const TANKER_STATUS_DISPLAY: Record<
  TankerStatus,
  { label: string; tone: "success" | "pending" | "danger" | "neutral" }
> = {
  PENDING_APPROVAL: { label: "Pending approval", tone: "pending" },
  ACTIVE: { label: "Active", tone: "success" },
  INACTIVE: { label: "Maintenance / Paused", tone: "neutral" },
  REJECTED: { label: "Rejected", tone: "danger" },
  RETIRED: { label: "Retired", tone: "neutral" },
};

export function getTankerStatusDisplay(status: TankerStatus) {
  return TANKER_STATUS_DISPLAY[status];
}
