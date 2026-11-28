"use client";

import { useState } from "react";
import Link from "next/link";
import type { DeliverySchedule, ScheduledOccurrence } from "@/types/schedule";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";

interface CustomerScheduleCalendarProps {
  schedules: DeliverySchedule[];
  onDeliverToday: (id: string) => Promise<void>;
  onSkip: (id: string) => Promise<void>;
  onToggleStatus: (schedule: DeliverySchedule) => Promise<void>;
  onCancel: (id: string) => Promise<void>;
  deliveringTodayId: string | null;
}

function toLocalDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function CustomerScheduleCalendar({
  schedules,
  onDeliverToday,
  onSkip,
  onToggleStatus,
  onCancel,
  deliveringTodayId,
}: CustomerScheduleCalendarProps) {
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const todayStr = toLocalDateString(new Date());
  const [selectedDateStr, setSelectedDateStr] = useState<string>(todayStr);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  function prevMonth() {
    setCurrentDate(new Date(year, month - 1, 1));
  }

  function nextMonth() {
    setCurrentDate(new Date(year, month + 1, 1));
  }

  // Pre-calculate occurrences mapped by date string (YYYY-MM-DD)
  const occurrencesByDate = new Map<string, Array<{ schedule: DeliverySchedule; occurrence: ScheduledOccurrence }>>();
  for (const schedule of schedules) {
    for (const occ of schedule.occurrences || []) {
      const dStr = toLocalDateString(new Date(occ.scheduledFor));
      const list = occurrencesByDate.get(dStr) || [];
      list.push({ schedule, occurrence: occ });
      occurrencesByDate.set(dStr, list);
    }
  }

  // Calculate upcoming runs for active schedules
  const upcomingRunsByDate = new Map<string, Array<{ schedule: DeliverySchedule; projected: boolean }>>();
  for (const schedule of schedules) {
    if (schedule.status === "ACTIVE") {
      let candidate = new Date(schedule.nextRunAt);
      const endLimit = schedule.endDate ? new Date(schedule.endDate) : new Date(year, month + 2, 0);

      // Add actual nextRunAt
      const nextRunStr = toLocalDateString(candidate);
      const list = upcomingRunsByDate.get(nextRunStr) || [];
      list.push({ schedule, projected: false });
      upcomingRunsByDate.set(nextRunStr, list);

      // Project up to 10 future recurring occurrences within view range
      if (schedule.frequency !== "ONE_TIME") {
        let count = 0;
        while (count < 10) {
          count++;
          const nextDate = new Date(candidate);
          if (schedule.frequency === "DAILY") {
            nextDate.setDate(nextDate.getDate() + 1);
          } else if (schedule.frequency === "EVERY_TWO_DAYS") {
            nextDate.setDate(nextDate.getDate() + 2);
          } else if (schedule.frequency === "WEEKLY") {
            nextDate.setDate(nextDate.getDate() + 7);
          }
          if (nextDate.getTime() > endLimit.getTime()) break;
          candidate = nextDate;
          const projStr = toLocalDateString(candidate);
          const pList = upcomingRunsByDate.get(projStr) || [];
          pList.push({ schedule, projected: true });
          upcomingRunsByDate.set(projStr, pList);
        }
      }
    }
  }

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  const calendarDays: Array<{ dayNumber: number; dateStr: string; isCurrentMonth: boolean }> = [];

  // Previous month trailing days
  const prevMonthDaysCount = new Date(year, month, 0).getDate();
  for (let i = firstDayOfMonth - 1; i >= 0; i--) {
    const d = prevMonthDaysCount - i;
    const dObj = new Date(year, month - 1, d);
    calendarDays.push({ dayNumber: d, dateStr: toLocalDateString(dObj), isCurrentMonth: false });
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    const dObj = new Date(year, month, d);
    calendarDays.push({ dayNumber: d, dateStr: toLocalDateString(dObj), isCurrentMonth: true });
  }

  // Next month leading days to complete grid (multiples of 7)
  const remainingCells = (7 - (calendarDays.length % 7)) % 7;
  for (let d = 1; d <= remainingCells; d++) {
    const dObj = new Date(year, month + 1, d);
    calendarDays.push({ dayNumber: d, dateStr: toLocalDateString(dObj), isCurrentMonth: false });
  }

  const selectedOccurrences = occurrencesByDate.get(selectedDateStr) || [];
  const selectedUpcoming = upcomingRunsByDate.get(selectedDateStr) || [];

  return (
    <div className="space-y-6">
      <Card className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        {/* Month Navigation Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <h3 className="font-display text-lg font-bold text-ink">
              {monthNames[month]} {year}
            </h3>
            <button
              type="button"
              onClick={() => {
                setCurrentDate(new Date());
                setSelectedDateStr(todayStr);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 min-h-[32px]"
            >
              Today
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Previous month"
              className="grid h-11 w-11 min-h-[44px] min-w-[44px] place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Next month"
              className="grid h-11 w-11 min-h-[44px] min-w-[44px] place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition"
            >
              ›
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-4 py-3 text-[11px] text-slate-500 border-b border-slate-100">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            <span>Dispatched</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
            <span>Upcoming Dispatch</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
            <span>Skipped</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            <span>Failed</span>
          </div>
        </div>

        {/* Weekday Columns */}
        <div className="grid grid-cols-7 gap-1 pt-3 text-center text-xs font-bold text-slate-400">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
            <div key={day} className="py-1">
              {day}
            </div>
          ))}
        </div>

        {/* Calendar Grid */}
        <div className="grid grid-cols-7 gap-1 pt-1">
          {calendarDays.map((cell) => {
            const isToday = cell.dateStr === todayStr;
            const isSelected = cell.dateStr === selectedDateStr;
            const occs = occurrencesByDate.get(cell.dateStr) || [];
            const upcomings = upcomingRunsByDate.get(cell.dateStr) || [];
            const hasDispatched = occs.some((o) => o.occurrence.status === "DISPATCHED");
            const hasSkipped = occs.some((o) => o.occurrence.status === "SKIPPED");
            const hasFailed = occs.some((o) => o.occurrence.status === "FAILED");
            const hasUpcoming = upcomings.length > 0;

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => setSelectedDateStr(cell.dateStr)}
                className={`relative flex min-h-[56px] sm:min-h-[64px] flex-col items-center justify-start rounded-xl p-1.5 transition text-left focus:outline-none ${
                  isSelected
                    ? "border-2 border-primary-500 bg-primary-50/50 shadow-sm"
                    : isToday
                    ? "border border-sky-300 bg-sky-50/30"
                    : cell.isCurrentMonth
                    ? "border border-slate-100 bg-white hover:bg-slate-50"
                    : "border border-transparent bg-slate-50/40 text-slate-300"
                }`}
              >
                <span
                  className={`text-xs font-bold ${
                    isSelected
                      ? "text-primary-700"
                      : isToday
                      ? "rounded-full bg-sky-600 px-1.5 py-0.5 text-white text-[10px]"
                      : cell.isCurrentMonth
                      ? "text-slate-700"
                      : "text-slate-400"
                  }`}
                >
                  {cell.dayNumber}
                </span>

                {/* Event Indicators */}
                <div className="mt-1 flex flex-wrap justify-center gap-1">
                  {hasDispatched && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" title="Dispatched" />
                  )}
                  {hasUpcoming && (
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-500" title="Upcoming Dispatch" />
                  )}
                  {hasSkipped && (
                    <span className="h-1.5 w-1.5 rounded-full bg-slate-400" title="Skipped" />
                  )}
                  {hasFailed && (
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500" title="Failed" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Selected Day Details Panel */}
      <Card className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Deliveries For Selected Date
            </span>
            <h4 className="font-display text-base sm:text-lg font-bold text-ink">
              {new Date(selectedDateStr + "T00:00:00").toLocaleDateString("en-IN", {
                weekday: "long",
                year: "numeric",
                month: "long",
                day: "numeric",
              })}
              {selectedDateStr === todayStr && (
                <span className="ml-2 text-xs font-semibold text-sky-600 bg-sky-50 px-2 py-0.5 rounded-full">
                  Today
                </span>
              )}
            </h4>
          </div>
        </div>

        {selectedOccurrences.length === 0 && selectedUpcoming.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            No scheduled deliveries or dispatches recorded for this date.
          </p>
        ) : (
          <div className="space-y-3">
            {/* Dispatched / Past Occurrences for this day */}
            {selectedOccurrences.map(({ schedule, occurrence }) => (
              <div
                key={occurrence.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-ink">
                      {schedule.capacity.label} · {schedule.waterType.name}
                    </span>
                    <Badge
                      tone={
                        occurrence.status === "DISPATCHED"
                          ? "success"
                          : occurrence.status === "SKIPPED"
                          ? "neutral"
                          : "danger"
                      }
                    >
                      {occurrence.status}
                    </Badge>
                  </div>
                  <p className="text-slate-500 mt-0.5">
                    Address: {schedule.address.formattedAddress} · Scheduled for {new Date(occurrence.scheduledFor).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                  </p>
                  {occurrence.failureReason && (
                    <p className="text-rose-600 mt-1 font-medium">Reason: {occurrence.failureReason}</p>
                  )}
                </div>

                {occurrence.requestId && (
                  <Link
                    href={`/requests/${occurrence.requestId}`}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-white border border-slate-200 px-4 py-2 text-xs font-bold text-primary-600 hover:bg-primary-50 transition"
                  >
                    Track Delivery →
                  </Link>
                )}
              </div>
            ))}

            {/* Upcoming Schedules for this day */}
            {selectedUpcoming.map(({ schedule, projected }) => {
              const isToday = selectedDateStr === todayStr;

              return (
                <div
                  key={`${schedule.id}-${projected ? "proj" : "next"}`}
                  className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 text-xs space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-ink text-sm">
                          {schedule.capacity.label} · {schedule.waterType.name}
                        </span>
                        <Badge tone="pending">
                          {projected ? "Projected" : "Next Dispatch"}
                        </Badge>
                      </div>
                      <p className="text-slate-500 mt-0.5">
                        Time Window: {schedule.deliveryTime} · {schedule.address.formattedAddress}
                      </p>
                    </div>

                    {/* Schedule Actions */}
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Deliver Today Instead (Item 7) */}
                      {schedule.status === "ACTIVE" && (
                        <button
                          type="button"
                          disabled={deliveringTodayId === schedule.id}
                          onClick={() => void onDeliverToday(schedule.id)}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-gradient-to-r from-sky-600 to-primary-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:from-sky-500 hover:to-primary-500 transition disabled:opacity-50"
                        >
                          {deliveringTodayId === schedule.id ? "Dispatching…" : "Deliver Today Instead"}
                        </button>
                      )}

                      {schedule.status === "ACTIVE" && !projected && (
                        <button
                          type="button"
                          onClick={() => void onSkip(schedule.id)}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                        >
                          Skip Next
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void onToggleStatus(schedule)}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                      >
                        {schedule.status === "ACTIVE" ? "Pause" : "Resume"}
                      </button>

                      <button
                        type="button"
                        onClick={() => void onCancel(schedule.id)}
                        className="inline-flex min-h-[44px] items-center justify-center px-3.5 py-2 text-xs font-semibold text-rose-600 hover:text-rose-700 transition"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>

                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
