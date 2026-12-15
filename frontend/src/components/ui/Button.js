import { Icon } from "./Icon";

const VARIANTS = {
  primary: "bg-gradient-to-b from-[#1D3F73] to-navy text-white shadow-sm hover:from-brand hover:to-brand disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none",
  secondary: "border border-slate-300 bg-white text-slate-700 shadow-sm hover:border-slate-400 hover:bg-slate-50 hover:text-navy disabled:border-slate-200 disabled:bg-white disabled:text-slate-400 disabled:shadow-none",
  danger: "bg-red-600 text-white shadow-sm hover:bg-red-700 disabled:bg-red-300 disabled:shadow-none",
  dangerOutline: "border border-red-200 bg-white text-red-600 shadow-sm hover:border-red-300 hover:bg-red-50",
  ghost: "text-brand hover:underline",
};

const SIZES = {
  sm: "h-7 px-2.5 text-xs",
  md: "h-9 px-3.5 text-sm",
  lg: "h-10 px-5 text-sm",
};

export function Button({ variant = "primary", size = "md", icon, loading = false, className = "", children, disabled, type = "button", ...props }) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-1 disabled:cursor-not-allowed ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    >
      {icon && !loading && <Icon name={icon} className={size === "sm" ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} />}
      {loading ? "Please wait…" : children}
    </button>
  );
}
