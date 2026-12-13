import { Icon } from "./Icon";

const VARIANTS = {
  primary: "bg-brand text-white hover:bg-brand-dark disabled:bg-slate-400",
  secondary: "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:text-slate-400",
  danger: "bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300",
  dangerOutline: "border border-red-300 bg-white text-red-600 hover:bg-red-50",
  ghost: "text-brand-accent hover:underline",
};

const SIZES = {
  sm: "h-7 px-2.5 text-xs",
  md: "h-9 px-4 text-sm",
  lg: "h-11 px-5 text-sm",
};

export function Button({ variant = "primary", size = "md", icon, loading = false, className = "", children, disabled, type = "button", ...props }) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    >
      {icon && !loading && <Icon name={icon} className="h-4 w-4" />}
      {loading ? "Please wait…" : children}
    </button>
  );
}
