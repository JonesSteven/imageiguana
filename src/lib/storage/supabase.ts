import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { StorageDriver } from "./types";

/**
 * Supabase Storage backend: objects in a private bucket, keyed by the same
 * relPaths the local driver uses (forward slashes). The secret key stays
 * server-side; all client access is proxied through the app's routes.
 */
export class SupabaseDriver implements StorageDriver {
  private client: SupabaseClient | null = null;

  constructor(
    private readonly config: { url: string; secretKey: string; bucket: string }
  ) {}

  /** Lazy so importing the module never requires env vars at build time. */
  private storage() {
    this.client ??= createClient(this.config.url, this.config.secretKey, {
      auth: { persistSession: false },
    });
    return this.client.storage.from(this.config.bucket);
  }

  /** Bucket keys always use forward slashes, whatever the local separator. */
  private key(relPath: string): string {
    return relPath.split(path.sep).join("/");
  }

  async write(relPath: string, data: Buffer, mime: string): Promise<void> {
    // upsert keeps job retries idempotent.
    const { error } = await this.storage().upload(this.key(relPath), data, {
      contentType: mime,
      upsert: true,
    });
    if (error) {
      throw new Error(`Supabase upload failed for ${relPath}: ${error.message}`);
    }
  }

  async read(relPath: string): Promise<Buffer> {
    const { data, error } = await this.storage().download(this.key(relPath));
    if (error || !data) {
      throw new Error(
        `Supabase download failed for ${relPath}: ${error?.message ?? "no data"}`
      );
    }
    return Buffer.from(await data.arrayBuffer());
  }

  async exists(relPath: string): Promise<boolean> {
    const { data, error } = await this.storage().info(this.key(relPath));
    if (error) return false;
    return data != null;
  }

  async delete(relPath: string): Promise<void> {
    // remove() does not error on missing keys.
    const { error } = await this.storage().remove([this.key(relPath)]);
    if (error) {
      throw new Error(`Supabase delete failed for ${relPath}: ${error.message}`);
    }
  }
}
