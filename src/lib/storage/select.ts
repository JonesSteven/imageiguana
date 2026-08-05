import type { StorageDriver } from "./types";
import { SupabaseDriver } from "./supabase";

export type StorageConfig = { url: string; secretKey: string; bucket: string };

/**
 * Resolve the Supabase storage config from env. Pure (env passed in) so it's
 * unit-testable; throws with actionable messages on misconfiguration.
 */
export function resolveStorageConfig(
  env: Record<string, string | undefined>
): StorageConfig {
  const backend = env.STORAGE_BACKEND?.trim();
  if (backend && backend !== "supabase") {
    throw new Error(
      `STORAGE_BACKEND "${backend}" is not supported: local storage was removed; this app is Supabase-only`
    );
  }
  const missing = (["SUPABASE_URL", "SUPABASE_SECRET_KEY", "SUPABASE_BUCKET"] as const).filter(
    (name) => !env[name]?.trim()
  );
  if (missing.length > 0) {
    throw new Error(`Supabase storage requires env vars: ${missing.join(", ")}`);
  }
  return {
    url: env.SUPABASE_URL!.trim(),
    secretKey: env.SUPABASE_SECRET_KEY!.trim(),
    bucket: env.SUPABASE_BUCKET!.trim(),
  };
}

let driver: StorageDriver | null = null;

export function getDriver(): StorageDriver {
  driver ??= new SupabaseDriver(resolveStorageConfig(process.env));
  return driver;
}
