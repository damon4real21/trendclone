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
        className="flex shrink-0 items-center justify-center rounded-full bg-zinc-200 text-[11px] font-semibold text-zinc-500 dark:bg-zinc-700 dark:text-zinc-300"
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
      className="shrink-0 rounded-full bg-zinc-100 object-cover dark:bg-zinc-800"
    />
  );
}