"use client";

import { useState } from "react";

export function BrandMark({ size = 44 }) {
  const [hasLogo, setHasLogo] = useState(true);
  return hasLogo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/cui-logo.png"
      alt="COMSATS University Islamabad"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="shrink-0 self-center rounded-full bg-white object-contain"
      onError={() => setHasLogo(false)}
    />
  ) : (
    <span
      style={{ width: size, height: size }}
      className="flex shrink-0 items-center justify-center rounded-full border-2 border-white/80 bg-white text-xs font-bold tracking-tight text-brand"
    >
      CUI
    </span>
  );
}
