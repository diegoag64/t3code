import { CommandId, type MessageId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import { type OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import {
  type PromptTitleBackfillInput,
  type PromptTitleBackfillStatus,
} from "@t3tools/contracts/threadTitle";
import { isAttachmentOnlyBootstrapPrompt } from "@t3tools/shared/composerContextReferences";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { isNativeMaintenanceCommand } from "./CommandPolicy.ts";
import type { ThreadManagementService } from "./ThreadManagementService.ts";

type Candidate = { threadId: ThreadId; messageId: MessageId };

export function needsPromptTitle(item: OrchestrationV2TurnItem) {
  return (
    item.type === "user_message" &&
    item.createdBy === "user" &&
    item.status !== "pending" &&
    !item.messageId.startsWith("async-answer:") &&
    !item.title?.trim() &&
    !item.senderThreadId &&
    !item.linkedSender &&
    !item.scheduledTaskId &&
    (item.inputIntent === "turn_start" || item.inputIntent === "queued_turn") &&
    (item.textOmitted ||
      (item.text.trim().length > 0 &&
        !isNativeMaintenanceCommand(item) &&
        !isAttachmentOnlyBootstrapPrompt(item.text)))
  );
}

function active(
  thread: { settledOverride: string | null; snoozedUntil?: DateTime.Utc | null | undefined },
  now: DateTime.Utc,
) {
  return (
    thread.settledOverride !== "settled" &&
    (!thread.snoozedUntil ||
      DateTime.toEpochMillis(thread.snoozedUntil) <= DateTime.toEpochMillis(now))
  );
}

export const makePromptTitleBackfill = Effect.fn("makePromptTitleBackfill")(function* (
  threads: ThreadManagementService["Service"],
  generate: (input: {
    threadId: ThreadId;
    requestId: CommandId;
    kind: { type: "initial"; promptOnly: true; messageId: MessageId };
  }) => Effect.Effect<boolean>,
) {
  const scope = yield* Effect.scope;
  const random = yield* SecureRandom.SecureRandom;
  // Store only IDs for this preview. Completed titles live on the turn items, so a fresh
  // scan after a server restart naturally resumes without a second persistence format.
  let queue: Candidate[] = [];
  let state: PromptTitleBackfillStatus = {
    phase: "idle",
    previewId: "",
    total: 0,
    processed: 0,
    failed: 0,
  };
  const scan = Effect.fn("PromptTitleBackfill.scan")(function* () {
    const now = yield* DateTime.now;
    const candidates: Candidate[] = [];
    for (const thread of yield* threads.listProjectThreads({ includeSubagents: false })) {
      if (!active(thread, now)) continue;
      const { turnItems } = yield* threads.getThreadRecords(thread.id, ["turnItems"], {
        turnItemTypes: ["user_message"],
      });
      for (const item of turnItems) {
        if (item.type === "user_message" && needsPromptTitle(item))
          candidates.push({ threadId: thread.id, messageId: item.messageId });
      }
      yield* Effect.yieldNow;
    }
    queue = candidates;
    state = { ...state, phase: candidates.length ? "ready" : "done", total: candidates.length };
  });

  const processOne = Effect.fn("PromptTitleBackfill.processOne")(function* ({
    threadId,
    messageId,
  }: Candidate) {
    const { thread, turnItems } = yield* threads.getThreadRecords(threadId, ["turnItems"], {
      firstUserMessageItemForMessageId: messageId,
    });
    const item = turnItems[0];
    if (
      thread.deletedAt ||
      thread.archivedAt ||
      !active(thread, yield* DateTime.now) ||
      !item ||
      !needsPromptTitle(item)
    )
      return true;
    return yield* generate({
      threadId,
      requestId: CommandId.make(`prompt-title:${state.previewId}:${state.processed}`),
      kind: { type: "initial", promptOnly: true, messageId },
    });
  });
  const run = Effect.fn("PromptTitleBackfill.run")(function* () {
    while (state.phase === "running" && state.processed < queue.length) {
      const ok = yield* processOne(queue[state.processed]!).pipe(Effect.orElseSucceed(() => false));
      state = { ...state, processed: state.processed + 1, failed: state.failed + (ok ? 0 : 1) };
    }
    if (state.processed === queue.length) {
      queue = [];
      state = { ...state, phase: "done" };
    } else state = { ...state, phase: "paused" };
  });

  let worker: Fiber.Fiber<void> | undefined;
  const control = Effect.fn("PromptTitleBackfill.control")(function* (
    input: PromptTitleBackfillInput,
  ) {
    if (input.action === "status") return state;
    const previewId = input.action === "preview" ? yield* random.uuidV4() : "";
    const { action } = input;
    if (action === "preview" && ["idle", "ready", "done", "failed"].includes(state.phase)) {
      state = { phase: "scanning", previewId, total: 0, processed: 0, failed: 0 };
      queue = [];
      worker = yield* scan().pipe(
        Effect.catchCause((cause) => {
          state = { ...state, phase: "failed" };
          return Effect.logWarning("Could not preview missing prompt titles", cause);
        }),
        Effect.forkIn(scope),
      );
    } else if (input.previewId === state.previewId) {
      if (
        (action === "start" && state.phase === "ready") ||
        (action === "resume" && state.phase === "paused")
      ) {
        state = { ...state, phase: "running" };
        worker = yield* run().pipe(
          Effect.catchCause((cause) => {
            state = { ...state, phase: "failed" };
            return Effect.logWarning("Could not generate missing prompt titles", cause);
          }),
          Effect.forkIn(scope),
        );
      } else if (action === "cancel" && (state.phase === "ready" || state.phase === "paused")) {
        queue = [];
        state = { phase: "idle", previewId: "", total: 0, processed: 0, failed: 0 };
      } else if (action === "pause" && state.phase === "running") {
        state = { ...state, phase: "pausing" };
      }
    }
    return state;
  }, Effect.uninterruptible);
  return { control, drain: Effect.suspend(() => (worker ? Fiber.join(worker) : Effect.void)) };
});
