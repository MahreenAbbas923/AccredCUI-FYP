const RULES = [
  { label: "At least 12 characters", test: (value) => value.length >= 12 },
  { label: "Uppercase and lowercase letters", test: (value) => /[a-z]/.test(value) && /[A-Z]/.test(value) },
  { label: "At least one number and one symbol", test: (value) => /\d/.test(value) && /[^A-Za-z0-9]/.test(value) },
  { label: "Do not reuse your current password", test: () => null },
];

export function PasswordRules({ password = "" }) {
  return (
    <div className="rounded-md bg-slate-50 p-4">
      <p className="text-xs font-semibold text-slate-800">Password requirements</p>
      <ul className="mt-2 space-y-1 text-xs">
        {RULES.map((rule) => {
          const passed = password ? rule.test(password) : null;
          return (
            <li key={rule.label} className={passed === true ? "text-emerald-700" : passed === false ? "text-red-600" : "text-slate-500"}>
              {passed === true ? "✓ " : ""}
              {rule.label}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
