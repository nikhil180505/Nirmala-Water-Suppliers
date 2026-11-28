import { ButtonHTMLAttributes, forwardRef } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost";
type ButtonSize = "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary: "bg-primary-500 text-white shadow-sm hover:-translate-y-px hover:bg-primary-600 hover:shadow-md disabled:translate-y-0 disabled:bg-primary-300",
  secondary: "bg-accent-500 text-ink hover:-translate-y-px hover:bg-accent-600 disabled:bg-accent-300 disabled:text-white",
  ghost: "border border-line bg-white/80 text-ink hover:border-primary-500 hover:bg-primary-50 hover:text-primary-700",
};

const sizeStyles: Record<ButtonSize, string> = {
  md: "min-h-[44px] px-4 py-2.5 text-sm",
  lg: "min-h-12 px-6 py-3 text-base",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", size = "md", isLoading, disabled, className = "", children, ...props }, ref) => (
    <button
      ref={ref}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition duration-200 ease-out disabled:cursor-not-allowed disabled:opacity-60 ${variantStyles[variant]} ${sizeStyles[size]} ${className}`}
      {...props}
    >
      {isLoading && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  )
);

Button.displayName = "Button";
