import { HTMLAttributes } from "react";

export function Card({ className = "", children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-xl border border-line bg-white shadow-[0_8px_24px_rgba(13,45,60,.045)] ${className}`} {...props}>{children}</div>;
}
