import { HTMLAttributes } from "react";

type BadgeTone = "success" | "pending" | "danger" | "neutral";

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

const toneStyles: Record<BadgeTone, string> = {
  success: "bg-status-successBg text-status-success",
  pending: "bg-status-pendingBg text-status-pending",
  danger: "bg-status-dangerBg text-status-danger",
  neutral: "bg-line text-ink-muted",
};

export function Badge({ tone = "neutral", className = "", children, ...props }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${toneStyles[tone]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}
