import { Badge } from "@/components/ui/Badge";
import { getOrderStatusDisplay, type OrderStatus } from "@/utils/orderStatus";

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { label, tone } = getOrderStatusDisplay(status);
  return <Badge tone={tone}>{label}</Badge>;
}
