/**
 * A storage backend moves bytes by relPath key (e.g. "images/2026/08/03/x.jpg").
 * Path construction and HTTP concerns live in the storage facade
 * (src/lib/storage.ts); drivers only store, fetch, and probe.
 */
export interface StorageDriver {
  write(relPath: string, data: Buffer, mime: string): Promise<void>;
  /** Throws when the key is missing — callers map that to a 404. */
  read(relPath: string): Promise<Buffer>;
  exists(relPath: string): Promise<boolean>;
  /** Remove the object; a missing key is not an error. */
  delete(relPath: string): Promise<void>;
}
