"use client";

/**
 * Wallet sign-in from the browser: the injected wallet (Phantom, Backpack, Solflare) signs a plain-text line, the
 * server checks it and sets a session cookie naming the wallet. No transaction, no fees, no wallet-adapter dependency:
 * every major Solana wallet injects connect() + signMessage().
 */

interface InjectedWallet {
  connect: () => Promise<{ publicKey: { toString(): string } } | void>;
  publicKey?: { toString(): string } | null;
  signMessage: (msg: Uint8Array, display?: string) => Promise<{ signature: Uint8Array } | Uint8Array>;
}

declare global {
  interface Window {
    phantom?: { solana?: InjectedWallet };
    solana?: InjectedWallet;
    backpack?: InjectedWallet;
    solflare?: InjectedWallet;
  }
}

const injected = () => window.phantom?.solana ?? window.backpack ?? window.solflare ?? window.solana ?? null;

// Must match signInMessage() in lib/karma/access.ts byte for byte.
const message = (wallet: string, host: string, issuedAt: string) =>
  `Karma: sign in to unlock coin scans.\nNo transaction, no fees.\n\nWallet: ${wallet}\nDomain: ${host}\nIssued: ${issuedAt}`;

/** Signs in with the browser's wallet. Throws a readable error when there is none or the user cancels. */
export async function signInWithWallet(): Promise<string> {
  const w = injected();
  if (!w) throw new Error("no Solana wallet found in this browser. install Phantom, Backpack or Solflare.");
  const res = await w.connect();
  const pk = (res && "publicKey" in res ? res.publicKey : w.publicKey)?.toString();
  if (!pk) throw new Error("wallet didn't share an address");
  const issuedAt = new Date().toISOString();
  const signed = await w.signMessage(new TextEncoder().encode(message(pk, window.location.host, issuedAt)), "utf8");
  const sig = signed instanceof Uint8Array ? signed : signed.signature;
  const r = await fetch("/api/auth", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: pk, issuedAt, signature: btoa(String.fromCharCode(...sig)) }),
  });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "sign-in failed");
  return pk;
}

export async function signOut(): Promise<void> {
  await fetch("/api/auth", { method: "DELETE" });
}
