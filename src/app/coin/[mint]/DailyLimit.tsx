/** What a visitor meets on a coin Karma has never read, once today's free fresh scans are used. */
export default function DailyLimit({ used, daily }: { used: number; daily: number }) {
  return (
    <div className="px-6 py-8">
      <p className="silk text-sm tracking-[0.14em] text-zinc-300">THAT&apos;S TODAY&apos;S FRESH SCANS</p>
      <p className="mt-3 text-sm leading-relaxed text-zinc-400">
        You&apos;ve used {Math.min(used, daily)} of {daily} today. A fresh scan reads every holder off the chain, and each one costs real money to run, so
        Karma keeps a daily limit to stay free.
      </p>
      <p className="mt-2 text-sm leading-relaxed text-zinc-400">Coins Karma has already read, caller cards, the board and the proof stay open.</p>
      <p className="mt-4 text-xs text-zinc-600">Fresh scans reset at 00:00 UTC.</p>
    </div>
  );
}
