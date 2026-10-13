import { unstable_cache } from "next/cache";
import { withBudget } from "./http";
import { FEE_WALLET } from "./roadmap";
import { serverRpc } from "./registry";

/** Successful reads are reused this long. A failed read is not cached. */
export const FEE_BALANCE_REVALIDATE_SECONDS = 300;

/**
 * SOL balance of the creator-fee wallet.
 * Read-only: `getBalance` on the shared RPC client. No signature, no transaction, no key.
 * Throws when the chain doesn't answer, so the caller can fall back without storing the miss.
 */
async function readFeeWalletSol(): Promise<number> {
  const sol = await Promise.race([
    withBudget(10_000, () => serverRpc.getBalance(FEE_WALLET)).then((r) => r.value),
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("fee wallet balance timed out")), 10_000);
    }),
  ]);
  if (typeof sol !== "number" || !Number.isFinite(sol)) throw new Error("fee wallet balance missing");
  return sol;
}

const readFeeWalletSolCached = unstable_cache(readFeeWalletSol, ["karma-fee-wallet-sol", FEE_WALLET], {
  revalidate: FEE_BALANCE_REVALIDATE_SECONDS,
});

/** SOL in the fee wallet, or null when the read-only RPC call fails. */
export async function getFeeWalletSol(): Promise<number | null> {
  try {
    return await readFeeWalletSolCached();
  } catch {
    return null;
  }
}
