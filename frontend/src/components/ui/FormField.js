"use client";

import { useId, useState } from "react";
import { Icon } from "./Icon";

const CONTROL = "h-10 w-full rounded-md border bg-white px-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand/25 disabled:bg-slate-50 disabled:text-slate-500";

function controlClass(error) {
  return `${CONTROL} ${error ? "border-red-400" : "border-slate-300 focus:border-brand"}`;
}

export function Field({ label, required, hint, error, children, htmlFor }) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-800">
          {label}
          {required && " *"}
        </label>
      )}
      {children}
      {error ? <p className="text-xs text-red-600">{error}</p> : hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function TextInput({ label, required, hint, error, ...props }) {
  const id = useId();
  return (
    <Field label={label} required={required} hint={hint} error={error} htmlFor={id}>
      <input id={id} className={controlClass(error)} {...props} />
    </Field>
  );
}

export function PasswordInput({ label, required, hint, error, ...props }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} required={required} hint={hint} error={error} htmlFor={id}>
      <div className="relative">
        <input id={id} type={visible ? "text" : "password"} className={`${controlClass(error)} pr-10`} {...props} />
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-500 hover:text-brand"
          aria-label={visible ? "Hide password" : "Show password"}
        >
          <Icon name={visible ? "eyeOff" : "eye"} />
        </button>
      </div>
    </Field>
  );
}

export function SelectInput({ label, required, hint, error, options, placeholder, ...props }) {
  const id = useId();
  return (
    <Field label={label} required={required} hint={hint} error={error} htmlFor={id}>
      <select id={id} className={controlClass(error)} {...props}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Checkbox({ label, ...props }) {
  return (
    <label className="flex items-start gap-2 text-sm text-slate-700">
      <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand focus:ring-brand" {...props} />
      <span>{label}</span>
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder }) {
  return (
    <div className="relative min-w-0 flex-1">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">
        <Icon name="search" />
      </span>
      <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className={`${controlClass()} pl-9`} />
    </div>
  );
}

export function FilterSelect({ value, onChange, options, allLabel }) {
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)} className={`${controlClass()} w-auto min-w-40`}>
      <option value="">{allLabel}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
