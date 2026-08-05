import assert from "node:assert/strict";
import { test } from "node:test";
import { groupTurns } from "./turnGroups";

const t = (id: string, batchId: string | null) => ({ id, batchId });

test("single turns each form their own group", () => {
  const groups = groupTurns([t("a", null), t("b", null)]);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.map((g) => g.turns.length), [1, 1]);
});

test("consecutive same-batch turns collapse into one group", () => {
  const groups = groupTurns([t("a", null), t("b", "x"), t("c", "x"), t("d", "x"), t("e", null)]);
  assert.deepEqual(groups.map((g) => g.turns.length), [1, 3, 1]);
  assert.equal(groups[1].batchId, "x");
  assert.deepEqual(groups[1].turns.map((x) => x.id), ["b", "c", "d"]);
});

test("different batches stay separate even when adjacent", () => {
  const groups = groupTurns([t("a", "x"), t("b", "x"), t("c", "y"), t("d", "y")]);
  assert.deepEqual(groups.map((g) => g.batchId), ["x", "y"]);
});

test("non-adjacent same-batch turns degrade to separate groups", () => {
  const groups = groupTurns([t("a", "x"), t("b", null), t("c", "x")]);
  assert.equal(groups.length, 3);
});

test("empty input produces no groups", () => {
  assert.deepEqual(groupTurns([]), []);
});
