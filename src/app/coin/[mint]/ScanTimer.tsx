"use client";

import { useEffect, useState } from "react";

/** Seconds since the holder scan started, with honest copy as the wait grows: a cold scan of a busy coin is slow. */
export default function ScanTimer() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const note =
    s < 45 ? "reading top holders and who funded them" : s < 100 ? "still reading: busy coins have long histories to walk" : "nearly there: the biggest coins take up to two or three minutes cold";
  return (
    <p className="mt-4 text-xs tnum text-zinc-500">
      {s}s · {note}
    </p>
  );
}
