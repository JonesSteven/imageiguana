import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveStorageConfig } from "./select";

const SUPABASE_ENV = {
  SUPABASE_URL: " https://x.supabase.co ",
  SUPABASE_SECRET_KEY: "sk",
  SUPABASE_BUCKET: "geminiimage",
};

test("resolves with trimmed values", () => {
  const expected = {
    url: "https://x.supabase.co",
    secretKey: "sk",
    bucket: "geminiimage",
  };
  assert.deepEqual(resolveStorageConfig(SUPABASE_ENV), expected);
  assert.deepEqual(
    resolveStorageConfig({ ...SUPABASE_ENV, STORAGE_BACKEND: "supabase" }),
    expected
  );
});

test("names every missing var", () => {
  assert.throws(
    () => resolveStorageConfig({}),
    /SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_BUCKET/
  );
  assert.throws(
    () => resolveStorageConfig({ SUPABASE_URL: "u", SUPABASE_BUCKET: "b" }),
    /requires env vars: SUPABASE_SECRET_KEY$/
  );
});

test("removed or unknown backend values throw a clear error", () => {
  assert.throws(
    () => resolveStorageConfig({ ...SUPABASE_ENV, STORAGE_BACKEND: "local" }),
    /STORAGE_BACKEND "local" is not supported/
  );
  assert.throws(
    () => resolveStorageConfig({ ...SUPABASE_ENV, STORAGE_BACKEND: "s3" }),
    /STORAGE_BACKEND "s3" is not supported/
  );
});
