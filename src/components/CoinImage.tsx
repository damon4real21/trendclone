"use client";

import { useState } from "react";

export function CoinImage({
  image,
  symbol,
  size = 32,
}: {
  image: string | null;
  symbol: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const letter = (symbol.trim().charAt(0) || "?").toUpperCase();
  const style = { width: size, height: size };
  if (!image || failed) {
    return (
      <span
        style={style}
        className="flex shrink-0 items-center justify-center rounded-full border border-edge2 bg-raise font-mono text-[11px] font-semibold text-fog"
      >
        {letter}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={image}
      alt=""
      width={size}
      height={size}
      style={style}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="shrink-0 rounded-full border border-edge bg-raise object-cover"
    />
  );
}