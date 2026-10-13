import { pumpFetch } from "../callouts";

/**
 * The pump.fun profile behind a wallet: X handle, follower count, bio, avatar, ban status. The X handle is the
 * one the account linked through pump.fun's own X sign-in, so it's the wallet's declared identity, not a guess.
 * One keyless request; null when the wallet has no pump.fun account (404) or pump.fun is unreachable.
 */
export interface PumpIdentity {
  username: string | null;
  x_username: string | null;
  followers: number | null;
  bio: string | null;
  avatar_url: string | null;
  /** pump.fun banned this account. A signal in itself, and shown on the card. */
  banned: boolean;
  is_pump_user: boolean;
  checked_at: number;
}

export async function fetchPumpProfile(wallet: string): Promise<PumpIdentity | null> {
  const res = await pumpFetch(`https://frontend-api-v3.pump.fun/users/${wallet}`).catch(() => null);
  if (!res?.ok) return null;
  const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!j) return null;
  return {
    username: (j.username as string) ?? null,
    x_username: (j.x_username as string) ?? null,
    followers: typeof j.followers === "number" ? j.followers : null,
    bio: ((j.bio as string) ?? "").trim() || null,
    avatar_url: (j.profile_image as string) ?? null,
    banned: !!j.is_banned,
    is_pump_user: !!j.is_pump_user,
    checked_at: Math.floor(Date.now() / 1000),
  };
}
