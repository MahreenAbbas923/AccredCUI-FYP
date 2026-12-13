import { Icon } from "./Icon";

const TONES = {
  info: { box: "bg-brand-light text-brand", icon: "info" },
  error: { box: "bg-red-50 text-red-700", icon: "alert" },
  warning: { box: "bg-amber-50 text-amber-800", icon: "alert" },
  success: { box: "bg-emerald-50 text-emerald-700", icon: "check" },
};

export function Alert({ tone = "info", children }) {
  const { box, icon } = TONES[tone];
  return (
    <div className={`flex gap-2 rounded-md px-3 py-2.5 text-sm ${box}`}>
      <Icon name={icon} className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}
