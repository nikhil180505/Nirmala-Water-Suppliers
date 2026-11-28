const DELIVERY_TIME_ZONE = "Asia/Kolkata";

export function formatEstimatedArrival(earliest: string, latest: string, now = new Date()) {
  const midpoint = new Date((new Date(earliest).getTime() + new Date(latest).getTime()) / 2);
  const dayFormatter = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: DELIVERY_TIME_ZONE,
  });
  const dateFormatter = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: DELIVERY_TIME_ZONE,
  });
  const timeFormatter = new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: DELIVERY_TIME_ZONE,
  });
  const today = dayFormatter.format(now);
  const tomorrow = dayFormatter.format(new Date(now.getTime() + 24 * 60 * 60 * 1000));
  const arrivalDay = dayFormatter.format(midpoint);
  const dayLabel = arrivalDay === today
    ? "Today"
    : arrivalDay === tomorrow
      ? "Tomorrow"
      : dateFormatter.format(midpoint);

  return `${dayLabel}, around ${timeFormatter.format(midpoint)}`;
}

export function formatDeliveryWindow(earliest: string, latest: string) {
  const start = new Date(earliest);
  const end = new Date(latest);
  const now = new Date();
  const dayFormatter = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: DELIVERY_TIME_ZONE,
  });
  const dateFormatter = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: DELIVERY_TIME_ZONE,
  });
  const timeFormatter = new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: DELIVERY_TIME_ZONE,
  });

  const startDay = dayFormatter.format(start);
  const endDay = dayFormatter.format(end);
  const today = dayFormatter.format(now);
  const tomorrow = dayFormatter.format(new Date(now.getTime() + 24 * 60 * 60 * 1000));
  const dateLabel = startDay !== endDay
    ? `${dateFormatter.format(start)}–${dateFormatter.format(end)}`
    : startDay === today
      ? "Today"
      : startDay === tomorrow
        ? "Tomorrow"
        : dateFormatter.format(start);

  const startParts = timeFormatter.formatToParts(start);
  const endParts = timeFormatter.formatToParts(end);
  const clock = (parts: Intl.DateTimeFormatPart[]) =>
    `${parts.find((part) => part.type === "hour")?.value}:${parts.find((part) => part.type === "minute")?.value}`;
  const startPeriod = startParts.find((part) => part.type === "dayPeriod")?.value;
  const endPeriod = endParts.find((part) => part.type === "dayPeriod")?.value;
  const timeLabel = startDay === endDay && startPeriod === endPeriod
    ? `${clock(startParts)}–${clock(endParts)} ${endPeriod}`
    : `${clock(startParts)} ${startPeriod}–${clock(endParts)} ${endPeriod}`;

  return `${dateLabel}, ${timeLabel}`;
}
