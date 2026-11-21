import Link from "next/link";
import { COIN_SECTION_BLURBS } from "@/lib/karma/read-copy";

/**
 * One plain line under each section title on the coin page: what you're looking at and why it matters, with the
 * glossary entry for the word behind it. Keyed by the section title, so every box gets it without per-panel wiring.
 */
const LINES = COIN_SECTION_BLURBS;

export default function Explain({ title }: { title: string }) {
  const key = title.replace(/^⚑\s*/, "").trim().toUpperCase();
  const line = LINES[key];
  if (!line) return null;
  return (
    <p className="-mt-1 mb-2 text-[11px] leading-snug text-zinc-500">
      {line[0]}{" "}
      <Link href={`/glossary#${line[1]}`} className="underline decoration-dotted hover:text-zinc-300">
        what&apos;s this?
      </Link>
    </p>
  );
}
