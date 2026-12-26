import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { Quickslot } from "@t3tools/contracts/settings";
import { describe, expect, it } from "@effect/vitest";

import { collectComposerModelMentions } from "./composerModelMentions.ts";
import { addQuickslot, insertQuickslotMention } from "./quickslots.ts";

const model = (name: string) => ({ provider: "claudeAgent" as ProviderInstanceId, model: name });

describe("quickslots", () => {
  it("adds unused models in unused colors until five slots are filled", () => {
    const candidates = ["a", "b", "c", "d", "e", "f"].map(model);
    let slots: ReadonlyArray<Quickslot> = [{ ...model("b"), color: "red" }];
    for (let press = 0; press < 6; press += 1) slots = addQuickslot(slots, candidates);
    expect(slots.map((slot) => slot.model)).toEqual(["b", "a", "c", "d", "e"]);
    expect(new Set(slots.map((slot) => slot.color)).size).toBe(5);
    expect(addQuickslot([], [])).toEqual([]);
  });

  it.each([
    ["", 0, 0, "model:claudeAgent/opus ", 23],
    ["review with", 11, 11, "review with model:claudeAgent/opus ", 35],
    ["use  please", 4, 4, "use model:claudeAgent/opus please", 27],
    ["use that now", 4, 8, "use model:claudeAgent/opus now", 27],
  ])("inserts the mention into %j with the caret after it", (text, start, end, result, cursor) => {
    const inserted = insertQuickslotMention(text, { start, end }, model("opus"));
    expect(inserted).toEqual({ text: result, cursor });
    expect(collectComposerModelMentions(inserted.text)).toHaveLength(1);
  });
});
