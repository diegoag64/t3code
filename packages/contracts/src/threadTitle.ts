import * as Schema from "effect/Schema";

import { CommandId, IsoDateTime } from "./baseSchemas.ts";

export const PROMPT_TITLE_LENGTH = 80;

export const PromptTitleBackfillInput = Schema.Struct({
  action: Schema.Literals(["status", "preview", "start", "pause", "resume", "cancel"]),
  previewId: Schema.optionalKey(Schema.String),
});
export type PromptTitleBackfillInput = typeof PromptTitleBackfillInput.Type;

export const PromptTitleBackfillStatus = Schema.Struct({
  phase: Schema.Literals([
    "idle",
    "scanning",
    "ready",
    "running",
    "pausing",
    "paused",
    "done",
    "failed",
  ]),
  previewId: Schema.String,
  total: Schema.Number,
  processed: Schema.Number,
  failed: Schema.Number,
});
export type PromptTitleBackfillStatus = typeof PromptTitleBackfillStatus.Type;

export const ThreadTitleRegeneration = Schema.Struct({
  requestId: CommandId,
  startedAt: IsoDateTime,
});
export type ThreadTitleRegeneration = typeof ThreadTitleRegeneration.Type;

export const ThreadTitleRegenerationStatus = Schema.Literals(["renamed", "unchanged", "failed"]);
export type ThreadTitleRegenerationStatus = typeof ThreadTitleRegenerationStatus.Type;

export const ThreadTitleRegenerationOutcome = Schema.Struct({
  status: ThreadTitleRegenerationStatus,
  message: Schema.optional(Schema.String),
});
export type ThreadTitleRegenerationOutcome = typeof ThreadTitleRegenerationOutcome.Type;

export const LastThreadTitleRegeneration = Schema.Struct({
  ...ThreadTitleRegenerationOutcome.fields,
  requestId: CommandId,
  completedAt: IsoDateTime,
});
export type LastThreadTitleRegeneration = typeof LastThreadTitleRegeneration.Type;
