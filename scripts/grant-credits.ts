/**
 * Give a wallet free scan credits, optionally with a one-time note shown in a pop-up on its first sign-in.
 *
 *   npm run grant-credits -- <wallet> <credits> [--welcome "text"]
 *
 * Credits land on `credits:<wallet>` (the balance lib/karma/credits.ts spends from), counted as `granted`, not bought.
 */

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

async function main() {
  const { db } = await import("../src/lib/karma/db");
  const { BASE58_ADDRESS } = await import("../src/lib/karma/data");
  const [wallet, n, flag, text] = process.argv.slice(2);
  const credits = Number(n);
  if (!wallet || !BASE58_ADDRESS.test(wallet) || !Number.isInteger(credits) || credits <= 0) {
    throw new Error('usage: npm run grant-credits -- <wallet> <credits> [--welcome "text"]');
  }
  const c = db();
  if (!c) throw new Error("no database configured");
  const now = new Date().toISOString();

  const key = `credits:${wallet}`;
  const { data, error } = await c.from("wallet_facts").select("v").eq("key", key).maybeSingle();
  if (error) throw error;
  const b = (data?.v as { credits: number; bought: number; spent: number; granted?: number } | undefined) ?? { credits: 0, bought: 0, spent: 0 };
  const next = { ...b, wallet, credits: b.credits + credits, granted: (b.granted ?? 0) + credits };
  const w = await c.from("wallet_facts").upsert({ key, v: next, exp: null, updated_at: now }, { onConflict: "key" });
  if (w.error) throw w.error;
  console.log(`${wallet}: ${b.credits} → ${next.credits} credits`);

  if (flag === "--welcome" && text) {
    const r = await c.from("wallet_facts").upsert({ key: `welcome:${wallet}`, v: { text, shown_at: null }, exp: null, updated_at: now }, { onConflict: "key" });
    if (r.error) throw r.error;
    console.log(`welcome note set: "${text}"`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

export {};
