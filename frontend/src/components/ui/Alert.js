import { Icon } from "./Icon";

const TONES = {
  info: { box: "border-blue-200 bg-brand-light text-navy", icon: "info", iconColor: "text-brand" },
  error: { box: "border-red-200 bg-red-50 text-red-800", icon: "alert", iconColor: "text-red-600" },
  warning: { box: "border-amber-200 bg-amber-50 text-amber-900", icon: "alert", iconColor: "text-amber-600" },
  success: { box: "border-emerald-200 bg-emerald-50 text-emerald-800", icon: "check", iconColor: "text-emerald-600" },
};

export function Alert({ tone = "info", children }) {
  const { box, icon, iconColor } = TONES[tone];
  return (
    <div className={`flex gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm leading-relaxed ${box}`}>
      <Icon name={icon} className={`mt-1 h-4 w-4 shrink-0 ${iconColor}`} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
