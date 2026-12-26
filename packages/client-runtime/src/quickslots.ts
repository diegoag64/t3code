import { MAX_QUICKSLOTS, QuickslotColor, type Quickslot } from "@t3tools/contracts/settings";
import { type ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { msg } from "gt-i18n";

import { formatComposerModelMention } from "./composerModelMentions.ts";

/** Mid-tone fills, so one set reads on both light and dark surfaces. */
export const QUICKSLOT_COLOR_HEX: Readonly<Record<QuickslotColor, string>> = {
  red: "#e5484d",
  orange: "#f0803c",
  yellow: "#e5b32a",
  green: "#3fa65a",
  teal: "#22a5a0",
  blue: "#3e7bf0",
  purple: "#8b5cf0",
  pink: "#e0549b",
};

export const QUICKSLOT_COLOR_LABELS: Readonly<Record<QuickslotColor, string>> = {
  red: msg("Red"),
  orange: msg("Orange"),
  yellow: msg("Yellow"),
  green: msg("Green"),
  teal: msg("Teal"),
  blue: msg("Blue"),
  purple: msg("Purple"),
  pink: msg("Pink"),
};

export interface QuickslotModel {
  readonly provider: ProviderInstanceId;
  readonly model: string;
}

const sameModel = (left: QuickslotModel, right: QuickslotModel) =>
  left.provider === right.provider && left.model === right.model;

/** Adds a slot with the first model and color not in use yet; unchanged when full or out of models. */
export function addQuickslot(
  slots: ReadonlyArray<Quickslot>,
  candidates: ReadonlyArray<QuickslotModel>,
): ReadonlyArray<Quickslot> {
  const next = candidates.find((candidate) => !slots.some((slot) => sameModel(slot, candidate)));
  if (slots.length >= MAX_QUICKSLOTS || next === undefined) return slots;
  const color =
    QuickslotColor.literals.find((candidate) => !slots.some((slot) => slot.color === candidate)) ??
    QuickslotColor.literals[0];
  return [...slots, { provider: next.provider, model: next.model, color }];
}

/** The prompt with the slot's model mention in place of the selection, and the caret after it. */
export function insertQuickslotMention(
  text: string,
  selection: { readonly start: number; readonly end: number },
  slot: QuickslotModel,
): { readonly text: string; readonly cursor: number } {
  const before = text.slice(0, selection.start);
  const after = text.slice(selection.end);
  const lead = before === "" || /\s$/u.test(before) ? "" : " ";
  const inserted = `${before}${lead}${formatComposerModelMention(slot.provider, slot.model)} `;
  return {
    text: inserted + (after.startsWith(" ") ? after.slice(1) : after),
    cursor: inserted.length,
  };
}
