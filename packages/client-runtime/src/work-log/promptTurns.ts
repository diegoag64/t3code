import {
  type OrchestrationV2Notification,
  type OrchestrationV2PendingBackgroundTask,
  type OrchestrationV2PlanArtifact,
  type OrchestrationV2Subagent,
  type OrchestrationV2PlanStep,
  isCompactionCommandMessage,
  isOrchestrationV2WorkActive,
  orchestrationV2SubagentDisplayStatus,
  type OrchestrationV2LinkedSender,
  type OrchestrationV2ProjectedTurnItem,
  type OrchestrationV2Run,
  type OrchestrationV2RunStatus,
  type OrchestrationV2TurnItem,
  type OrchestrationV2UserMessageInputIntent,
} from "@t3tools/contracts/orchestrationV2";
import { PROMPT_TITLE_LENGTH } from "@t3tools/contracts/threadTitle";
import { isThreadMoveMessage } from "@t3tools/contracts/orchestratorMcp";
import { type ChatAttachment } from "@t3tools/contracts/chatAttachment";
import { type AssetResource } from "@t3tools/contracts/assets";
import { type EnvironmentId, type ThreadId, RunId } from "@t3tools/contracts/baseSchemas";
import { type ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { MAX_TOOL_OUTPUT_IMAGES, toolOutputImageBlocks } from "@t3tools/shared/toolOutput";
import { viewedImagePreviewPath } from "@t3tools/shared/mediaPreview";
import {
  workEntryViewedImagePath,
  type WorkLogPresentationEntry,
  type ViewedImage,
} from "./presentation.ts";
import { reviewProgress } from "@t3tools/shared/promptProgress";
import type { ThreadCheckpointSummary } from "../state/threadCheckpoints.ts";
import { turnChanges, repositoryFilePath } from "../state/threadRepositories.ts";
import { toServerClock } from "../clock.ts";
import { threadTitleTextFromPrompt } from "../operations/threadTitle.ts";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import { truncate } from "@t3tools/shared/String";
import * as DateTime from "effect/DateTime";
import * as Equal from "effect/Equal";
import { msg, part, plural, type M } from "gt-i18n";
import { isSteerMessage, resolveUserMessagePresentation } from "../userMessage.ts";
import {
  createBackgroundWakeMatcher,
  startedByRun,
  isTerminalSubagentStatus,
  type WorkflowOpening,
} from "../state/subagentRuntime.ts";
import { backgroundWorkCount, splitPendingBackgroundWork } from "../state/threadExecution.ts";

type PromptMessage = Parameters<typeof resolveUserMessagePresentation>[0] & {
  readonly id: string;
  readonly runId: RunId | null;
  readonly streaming?: boolean | undefined;
  readonly inputIntent?: OrchestrationV2UserMessageInputIntent | undefined;
  readonly attachments?: ReadonlyArray<ChatAttachment> | undefined;
  readonly senderThreadId?: ThreadId | undefined;
  readonly linkedSender?: OrchestrationV2LinkedSender | undefined;
  readonly projectedItem?: OrchestrationV2ProjectedTurnItem;
  /** Set until the server's copy arrives, which carries these on its item and run. */
  readonly freshContext?: boolean | undefined;
  readonly providerInstanceId?: ProviderInstanceId | undefined;
};

type PromptSource = {
  readonly kind?: string;
  readonly type?: string;
  readonly runId?: RunId | null | undefined;
  readonly id: string;
  readonly message?: PromptMessage;
  readonly optimistic?: boolean | undefined;
  readonly projectedItem?: OrchestrationV2ProjectedTurnItem;
  readonly entry?: WorkLogPresentationEntry & {
    readonly projectedItem?: OrchestrationV2ProjectedTurnItem | undefined;
  };
  readonly itemId?: string;
  readonly activities?: ReadonlyArray<{
    readonly workEntry: WorkLogPresentationEntry;
    readonly projectedItem: OrchestrationV2ProjectedTurnItem;
  }>;
};

export type PromptRun = Pick<OrchestrationV2Run, "id" | "modelSelection"> &
  Partial<
    Pick<
      OrchestrationV2Run,
      | "startedAt"
      | "completedAt"
      | "requestedAt"
      | "status"
      | "manualContinuationOfRunId"
      | "sentDuringWorkOfRunId"
      | "freshContext"
    >
  >;

export const finalResponseLabel = msg("Final response");
export const goToTopLabel = msg("Go to top");
export const resumePromptLabel = msg("Resume");

export const activityScreenshotsLabel = msg("Activity Screenshots");
export type ActivityScreenshot =
  | ViewedImage
  | {
      readonly resource: Extract<AssetResource, { readonly _tag: "tool-output-image" }>;
    };
export interface ActivityScreenshots {
  readonly groupId: string;
  readonly expanded: boolean;
  readonly images: readonly ActivityScreenshot[];
}
type RowPart = "first" | "middle" | "last" | "only";
function rowPart(first: boolean, last: boolean): RowPart {
  if (first) return last ? "only" : "first";
  return last ? "last" : "middle";
}

export interface PromptRow {
  readonly activityPart?: RowPart;
  readonly activityScreenshots?: ActivityScreenshots;
  readonly finalResponse?: true;
  readonly promptTurn?: PromptTurn;
  readonly promptSteer?: true;
  readonly steerMarker?: string;
  readonly promptPart?: RowPart;
}

type AgentItem = Extract<OrchestrationV2TurnItem, { type: "subagent" }>;
export type PromptAgent = Pick<
  AgentItem,
  "providerInstanceId" | "driver" | "remoteChild" | "subagentId" | "status" | "childThreadId"
> & {
  readonly title: string;
  readonly progress: string;
  readonly displayStatus: AgentItem["status"];
  readonly started: number | null;
  readonly ended: number | null;
  readonly model: string;
};

export type PromptDetails = {
  readonly checkpoints?: readonly ThreadCheckpointSummary[] | undefined;
  readonly plans?: readonly OrchestrationV2PlanArtifact[] | undefined;
  readonly subagents?: readonly OrchestrationV2Subagent[] | undefined;
  /** Commands and tasks the agent waits on, from `awaitedBackgroundTasks`. */
  readonly awaitedTasks?: readonly OrchestrationV2PendingBackgroundTask[] | undefined;
};
const diffCache = new WeakMap<ThreadCheckpointSummary, ReturnType<typeof promptDiff>>();
function promptDiff(checkpoint: ThreadCheckpointSummary) {
  const { rootFiles, repositories, totals } = turnChanges(checkpoint);
  const paths = rootFiles.slice(0, 5).map((f) => f.path);
  for (const repo of repositories) {
    if (paths.length >= 5) break;
    for (const f of repo.files.slice(0, 5 - paths.length))
      paths.push(repositoryFilePath(repo.relativePath ?? repo.name, f.path));
  }
  return { ...totals, paths, runId: checkpoint.runId, turnCount: checkpoint.checkpointTurnCount };
}
export function promptFileCount(count: number, resolve: M) {
  return resolve(
    msg`${plural({ count }, { one: part`${{ count }} file`, other: part`${{ count }} files` })}`,
  );
}
export type PromptDiff = ReturnType<typeof promptDiff>;
function brief(text: string | undefined | null) {
  return truncate(text?.slice(0, 240).replace(/\s+/gu, " ").trim() ?? "", 96);
}
const agentCache = new WeakMap<
  AgentItem,
  { source: OrchestrationV2Subagent | undefined; value: PromptAgent }
>();
function promptAgent(item: AgentItem, source: OrchestrationV2Subagent | undefined) {
  const cached = agentCache.get(item);
  if (cached && cached.source === source) return cached.value;
  const start = source?.startedAt ?? item.startedAt;
  const end = source?.completedAt ?? item.completedAt;
  const value: PromptAgent = {
    providerInstanceId: item.providerInstanceId,
    driver: item.driver,
    subagentId: item.subagentId,
    remoteChild: source?.remoteChild ?? item.remoteChild,
    childThreadId: source?.childThreadId ?? item.childThreadId,
    status: source?.status ?? item.status,
    displayStatus: source ? orchestrationV2SubagentDisplayStatus(source) : item.status,
    title: brief(source?.title || item.title || item.prompt || source?.prompt),
    progress: brief(source?.progress || item.progress),
    model: source?.executedModel ?? source?.model ?? "",
    started: start ? DateTime.toEpochMillis(start) : null,
    ended: end ? DateTime.toEpochMillis(end) : null,
  };
  agentCache.set(item, { source, value });
  return value;
}

function agentPriority(agent: PromptAgent) {
  if (agent.status === "running" || agent.status === "waiting") return 0;
  if (agent.status === "pending") return 1;
  return agent.status === "failed" ? 2 : 3;
}

function liveProgress(steps: readonly OrchestrationV2PlanStep[], report: string, command: string) {
  const review = reviewProgress(report);
  if (review) return { label: `${review.done}/${review.total} ${review.unit}`, detail: command };
  const step =
    steps.find((s) => s.status === "running") ?? steps.find((s) => s.status === "pending");
  if (step)
    return {
      label: `${steps.filter((s) => s.status === "completed").length}/${steps.length}`,
      detail: brief(step.text),
    };
  return command ? { label: "", detail: command } : null;
}

export interface PromptTurn {
  readonly changes: readonly PromptDiff[];
  readonly progress: ReturnType<typeof liveProgress>;
  readonly runningCommand: boolean;
  /** Only this background work is left; the agent picks up again when it ends. */
  readonly waitingOn: readonly OrchestrationV2PendingBackgroundTask[];
  /** How the background command that started this card ended, when no prompt did. */
  readonly commandWake: OrchestrationV2Notification["outcome"] | null;
  readonly finishedAgents: number;

  readonly runSource: { readonly threadId: ThreadId; readonly runId: RunId } | null;
  readonly title: string;
  readonly attribution: ReturnType<typeof resolveUserMessagePresentation>["attribution"];
  readonly moved: boolean;
  readonly titleIsPrompt: boolean;
  readonly expanded: boolean;
  readonly status: OrchestrationV2RunStatus | undefined;
  readonly durationMs: number | undefined;
  readonly liveStartedAtMs: number | null;
  readonly providerInstanceId: ProviderInstanceId | undefined;
  readonly agentProviders: readonly PromptAgent[];
  readonly models: string;
  readonly commands: number;
  readonly agents: number;
  readonly partial: boolean;
  readonly pendingSteer: boolean;
  readonly steers: number;
  readonly lastSteer: string;
  readonly endOrdinal: number | undefined;
}

const previews = new WeakMap<PromptMessage, string>();

function compactTitle(text: string) {
  const clipped = truncate(text, PROMPT_TITLE_LENGTH);
  if (clipped === text) return clipped;
  const boundary = clipped.lastIndexOf(" ");
  return boundary >= 50 ? clipped.slice(0, boundary) + "…" : clipped;
}

function promptPreview(message: PromptMessage) {
  const cached = previews.get(message);
  if (cached !== undefined) return cached;
  const { text } = resolveUserMessagePresentation(message);
  const firstLine = text.trimStart().split(/\r?\n/, 1)[0] ?? "";
  const preview = compactTitle(
    threadTitleTextFromPrompt(firstLine.replace(/^(?:#{1,6}|[-*+])\s+/u, "")) ||
      message.attachments?.[0]?.name ||
      "",
  );
  previews.set(message, preview);
  return preview;
}

const statusLabels = {
  preparing: msg("Preparing"),
  starting: msg("Starting"),
  running: msg("Working"),
  queued: msg("Queued"),
  waiting: msg("Waiting"),
  interrupted: msg("Interrupted"),
  cancelled: msg("Cancelled"),
  failed: msg("Failed"),
  rolled_back: msg("Reverted"),
  completed: msg("Completed"),
} satisfies Record<OrchestrationV2RunStatus, string>;

/** Statuses that show a live spinner in the prompt header; queued and waiting stay static. */
export function promptTurnInProgress(turn: Pick<PromptTurn, "status">) {
  return turn.status === "preparing" || turn.status === "starting" || turn.status === "running";
}

/** Whether a new message can still affect the prompt; one just sent has no run status yet. */
export function promptTurnActive(turn: Pick<PromptTurn, "status">, isWorking: boolean) {
  return turn.status === undefined
    ? isWorking
    : promptTurnInProgress(turn) || turn.status === "waiting" || turn.status === "queued";
}

/** Only the prompt whose last run stopped or failed can pick its work back up. */
export function promptResumes(
  turn: Pick<PromptTurn, "runSource">,
  resumableRunId: RunId | null | undefined,
) {
  return resumableRunId != null && turn.runSource?.runId === resumableRunId;
}

function waitingLabel(tasks: PromptTurn["waitingOn"], resolve: M) {
  const { userAction, background } = splitPendingBackgroundWork(tasks, resolve);
  return (background ?? userAction)?.title;
}

function commandWakeTitle(outcome: NonNullable<PromptTurn["commandWake"]>) {
  if (outcome === "failed") return msg("Background command failed");
  return outcome === "cancelled"
    ? msg("Background command stopped")
    : msg("Background command finished");
}

export function promptTurnLabels(turn: PromptTurn, resolve: M) {
  const count = (kind: "command" | "subagent", n: number) =>
    n ? backgroundWorkCount(kind, n, resolve) + (turn.partial ? "+" : "") : null;
  return {
    title: turn.moved
      ? resolve(msg("Thread moved"))
      : turn.commandWake
        ? resolve(commandWakeTitle(turn.commandWake))
        : turn.title || resolve(msg("Prompt")),
    source:
      turn.attribution === "automation"
        ? resolve(msg("Automation"))
        : turn.attribution === "agent"
          ? resolve(msg("Agent"))
          : turn.attribution === "guest"
            ? resolve(msg("Guest"))
            : turn.attribution === "t3code"
              ? "T3 Code"
              : null,
    status:
      turn.status === "running" && turn.runningCommand
        ? resolve(msg("Running command"))
        : turn.waitingOn.length
          ? (waitingLabel(turn.waitingOn, resolve) ?? resolve(statusLabels.waiting))
          : turn.status
            ? resolve(statusLabels[turn.status])
            : resolve(msg("Prompt")),
    duration: turn.durationMs === undefined ? null : formatDuration(turn.durationMs, resolve),
    commands: count("command", turn.commands),
    agents:
      turn.agents > 1 && promptTurnInProgress(turn)
        ? `${turn.finishedAgents}/${count("subagent", turn.agents)}`
        : count("subagent", turn.agents),
    steered: turn.pendingSteer
      ? resolve(msg("Steer · waiting to be read"))
      : turn.steers
        ? resolve(msg("Steered"))
        : null,
  };
}

const steerSegment = ":steer:";

export function steerFoldRunId(runId: RunId, steerEntryId: string): RunId {
  return RunId.make(`${runId}${steerSegment}${steerEntryId}`);
}

export function workFoldLabel(
  row: PromptRow & { readonly label: string; readonly runId: RunId; readonly agentsOnly?: boolean },
  resolve: M,
) {
  if (!row.promptPart || row.agentsOnly) return row.label;
  return resolve(row.runId.includes(steerSegment) ? msg("Continued") : msg("Activity"));
}

export function livePromptDuration(
  startedMs: number,
  nowMs: number,
  environmentId: EnvironmentId,
  resolve: M,
) {
  return formatDuration(toServerClock(environmentId, nowMs) - startedMs, resolve);
}

export function mobilePromptDetails(
  turn: PromptTurn,
  resolve: M,
  environmentId: EnvironmentId,
  nowMs: number,
) {
  const { title, source, status, duration, commands, agents, steered } = promptTurnLabels(
    turn,
    resolve,
  );
  const stopped =
    turn.status === "interrupted" || turn.status === "cancelled" || turn.status === "rolled_back";
  return {
    title,
    visibleAgents: turn.expanded ? turn.agentProviders : turn.agentProviders.slice(0, 3),
    visibleChanges: turn.expanded ? turn.changes : turn.changes.slice(0, 1),
    duration:
      turn.liveStartedAtMs === null
        ? duration
        : livePromptDuration(turn.liveStartedAtMs, nowMs, environmentId, resolve),
    status,
    agents,
    icon: !turn.status
      ? "text.bubble"
      : turn.status === "completed"
        ? "checkmark.circle.fill"
        : turn.status === "failed"
          ? "exclamationmark.circle"
          : stopped
            ? "stop.fill"
            : "circle.dashed",
    summary: [
      turn.progress
        ? [turn.progress.label, truncate(turn.progress.detail, 36)].filter(Boolean).join(" ")
        : turn.status === "completed"
          ? null
          : status,
      source,
      steered && turn.steers > 1 ? `${steered} ×${turn.steers}` : steered,
      commands,
    ]
      .filter(Boolean)
      .join(" · "),
  } as const;
}

// Count before tool visibility and work folds, then group the rendered rows. Moving
// a steer earlier in the source would change which assistant replies those folds keep.
export function projectPromptTurns<Row extends { readonly id: string }>(
  sources: ReadonlyArray<PromptSource>,
  rows: ReadonlyArray<Row>,
  options: PromptDetails & {
    readonly runs: ReadonlyArray<PromptRun>;
    readonly latestRun?: {
      readonly runId: RunId;
      readonly status: OrchestrationV2RunStatus;
    } | null;
    readonly expanded: ReadonlySet<string>;
    readonly expandedGroups?: ReadonlySet<string>;
    readonly workflowOpening?: WorkflowOpening | null | undefined;
    readonly submittedMessageId?: string | null | undefined;
    readonly revealId?: string | null | undefined;
    /** `resolved` holds the errors a resumed prompt has moved past. */
    readonly keepVisible?: (row: Row, resolved: ReadonlySet<string>) => boolean;
    readonly cache?: WeakMap<Row, Row & PromptRow>;
  },
): {
  rows: Array<Row & PromptRow>;
  revealed: string | undefined;
  submittedPrompt: string | undefined;
  latestPrompt: string | undefined;
} {
  const runs = new Map(options.runs.map((run) => [run.id, run]));
  const diffs = new Map<RunId, PromptDiff>();
  for (const checkpoint of options.checkpoints ?? []) {
    if (
      checkpoint.status === "stale" ||
      (checkpoint.status !== "ready" && !checkpoint.repositories?.length)
    )
      continue;
    let diff = diffCache.get(checkpoint);
    if (!diff) {
      diff = promptDiff(checkpoint);
      diffCache.set(checkpoint, diff);
    }
    if (diff.count) diffs.set(checkpoint.runId, diff);
  }
  const plans = new Map<RunId, readonly OrchestrationV2PlanStep[]>();
  for (const plan of options.plans ?? []) {
    if (plan.kind !== "todo_list" || plan.status === "superseded") continue;
    const id = plan.reportedByRunId ?? plan.runId;
    if (id) plans.set(id, plan.steps);
  }
  const subagents = new Map(options.subagents?.map((agent) => [agent.id, agent]));
  const starts = new Map<string, PromptTurn | null>();
  const standalone = new Set<string>();
  const resolvedErrors = new Set<string>();
  const finalReplies = new Set<string>();
  const finalRenders = new Set<string>();
  const steerAnswers = new Map<string, string>();
  const galleries = new Map<string, ActivityScreenshots>();
  const steersById = new Map<string, string>();
  const wakes = createBackgroundWakeMatcher();
  let revealed: string | undefined;
  let submittedPrompt: string | undefined;
  let latestPrompt: string | undefined;
  let renderedIds: Set<string> | undefined;
  let compactRunId: RunId | null = null;
  let current:
    | {
        id: string;
        title: string;
        attribution: PromptTurn["attribution"];
        moved: boolean;
        titleIsPrompt: boolean;
        runId: RunId | null;
        threadId: ThreadId | null;
        runIds: RunId[];
        responseRunId: RunId | null;
        reply: { id: string; messageId: string; explicit: boolean } | undefined;
        /** The steer whose own run is current, when it was sent while only subagents worked. */
        joinedSteer?: string;
        renders: string[] | undefined;
        startedMs: number | undefined;
        endedMs: number;
        status: OrchestrationV2RunStatus | undefined;
        steps: readonly OrchestrationV2PlanStep[];
        report: string;
        command: string;
        runningCommand: boolean;
        commandWake: PromptTurn["commandWake"];
        models: Set<string>;
        agents: Map<string, PromptAgent>;
        agentReports: Map<string, string>;
        providerInstanceId: ProviderInstanceId | undefined;
        switched: boolean;
        screenshots?: Map<string, ActivityScreenshot>;
        commands: number;
        partial: boolean;
        errors: string[];
        steers: number;
        lastSteer?: PromptMessage;
        pendingSteer: boolean;
        endOrdinal: number | undefined;
      }
    | undefined;
  /** A later response takes the final one's place, so the steer keeps its own answer. */
  function keepSteerAnswer() {
    if (!current?.joinedSteer || !current.reply) return;
    if (current.status !== "completed" && !current.reply.explicit) return;
    const { id, messageId } = current.reply;
    for (const row of [...(current.renders ?? []), id, `assistant-meta:${messageId}`])
      steerAnswers.set(row, current.joinedSteer);
  }
  function recordRun(runId: RunId | null) {
    if (!current || runId === null) return;
    keepSteerAnswer();
    delete current.joinedSteer;
    const run = runs.get(runId);
    current.responseRunId = runId;
    current.reply = undefined;
    current.renders = undefined;
    if (!current.runIds.includes(runId)) current.runIds.push(runId);
    current.steps = plans.get(runId) ?? current.steps;
    current.report = "";
    current.command = "";
    current.runningCommand = false;
    current.status =
      run?.status ?? (options.latestRun?.runId === runId ? options.latestRun.status : undefined);
    if (run) current.models.add(run.modelSelection.model);
    if (run?.startedAt) current.startedMs ??= DateTime.toEpochMillis(run.startedAt);
    if (run?.completedAt) {
      current.endedMs = Math.max(current.endedMs, DateTime.toEpochMillis(run.completedAt));
    }
  }
  /** The resumed run keeps the prompt's card, and its clock skips the time it sat stopped. */
  function resumeRun(runId: RunId) {
    if (!current) return;
    for (const id of current.errors) {
      standalone.delete(id);
      resolvedErrors.add(id);
    }
    current.errors = [];
    const run = runs.get(runId);
    const resumedAt = run?.startedAt ?? run?.requestedAt;
    if (current.startedMs !== undefined && current.endedMs && resumedAt)
      current.startedMs += Math.max(0, DateTime.toEpochMillis(resumedAt) - current.endedMs);
    recordRun(runId);
  }
  function pendingTasks() {
    return (options.awaitedTasks ?? []).filter(
      (task) =>
        task.kind !== "subagent" &&
        task.runId !== undefined &&
        current?.runIds.includes(task.runId),
    );
  }
  function finish() {
    if (!current) return;
    const {
      id,
      startedMs,
      endedMs,
      models,
      commands,
      partial,
      agents,
      steers,
      lastSteer,
      endOrdinal,
    } = current;
    // A parent can finish before its delegated work and wake again later. Count the
    // whole interval once, including the gap between runs and overlapping children.
    const agentProviders = [...agents.values()];
    if (agentProviders.length > 3)
      agentProviders.sort(
        (a, b) => agentPriority(a) - agentPriority(b) || (b.started ?? 0) - (a.started ?? 0),
      );
    const activeAgents = agentProviders.filter((a) => isOrchestrationV2WorkActive(a.status));
    const ended = current.status === "completed";
    const waitingOn = ended && !activeAgents.length ? pendingTasks() : [];
    const parked = ended && (activeAgents.length > 0 || waitingOn.length > 0);
    const status = parked ? "running" : current.status;
    const live = promptTurnInProgress({ status });
    if (
      !activeAgents.length &&
      !waitingOn.length &&
      (status === "completed" || status === undefined || (current.reply?.explicit && live))
    ) {
      if (current.reply) finalReplies.add(current.reply.id);
      if (current.renders) for (const render of current.renders) finalRenders.add(render);
    } else {
      keepSteerAnswer();
    }
    const ids = current.runIds;
    const changes = ids.flatMap((id) => diffs.get(id) ?? []);
    const report =
      activeAgents.length === 1 && activeAgents[0]?.progress
        ? (current.agentReports.get(activeAgents[0].subagentId) ?? current.report)
        : current.report;
    if (current.screenshots && (options.expanded.has(id) || revealed === id)) {
      const groupId = "screenshots:" + id;
      galleries.set(id, {
        groupId,
        expanded: options.expandedGroups?.has(groupId) ?? false,
        images: [...current.screenshots.values()],
      });
    }
    latestPrompt = id;
    starts.set(id, {
      changes,
      progress:
        live && !waitingOn.length
          ? (liveProgress(current.steps, report, current.command) ??
            (activeAgents.length === 1 && activeAgents[0]?.progress
              ? { label: "", detail: activeAgents[0].progress }
              : null))
          : null,
      // Codex leaves a background command's row running after the turn that started it.
      runningCommand: live && !ended && current.runningCommand,
      waitingOn,
      commandWake: current.commandWake,
      finishedAgents: agentProviders.filter((a) => isTerminalSubagentStatus(a.status)).length,
      runSource:
        current.threadId && current.runIds.length
          ? {
              threadId: current.threadId,
              runId: ids.at(-1)!,
            }
          : null,
      title: current.title,
      attribution: current.attribution,
      moved: current.moved,
      titleIsPrompt: current.titleIsPrompt,
      expanded: options.expanded.has(id) || revealed === id,
      status,
      liveStartedAtMs: live ? (startedMs ?? null) : null,
      durationMs:
        !live && startedMs !== undefined && endedMs > startedMs ? endedMs - startedMs : undefined,
      models: [...models].join(" · "),
      commands,
      agents: agents.size,
      agentProviders,
      providerInstanceId: current.providerInstanceId,
      partial,
      steers,
      lastSteer: lastSteer ? promptPreview(lastSteer) : "",
      pendingSteer: current.pendingSteer,
      endOrdinal,
    });
    current = undefined;
  }
  /** The prompt's own turn is over and only its background work is left, so a message steers it. */
  function joinsWaitingPrompt(message: PromptMessage, optimistic: boolean) {
    if (
      !current ||
      current.status !== "completed" ||
      isCompactionCommandMessage(message) ||
      resolveUserMessagePresentation(message).attribution !== null
    )
      return false;
    const run = message.runId ? runs.get(message.runId) : undefined;
    // Only the session doing the waiting can be steered.
    const waitingInstance =
      current.responseRunId && runs.get(current.responseRunId)?.modelSelection.instanceId;
    const instance = run?.modelSelection.instanceId ?? message.providerInstanceId;
    if (
      message.freshContext ||
      run?.freshContext ||
      (waitingInstance && instance && instance !== waitingInstance)
    )
      return false;
    const agents = [...current.agents.values()];
    if (optimistic)
      return (
        agents.some((agent) => isOrchestrationV2WorkActive(agent.status)) ||
        pendingTasks().length > 0
      );
    if (run?.sentDuringWorkOfRunId && current.runIds.includes(run.sentDuringWorkOfRunId))
      return true;
    const requestedAt = run?.requestedAt;
    const turnEndedAt = current.responseRunId && runs.get(current.responseRunId)?.completedAt;
    if (!requestedAt || !turnEndedAt) return false;
    // Compared with when it was sent, so the card keeps the message after the work finishes.
    const sent = DateTime.toEpochMillis(requestedAt);
    if (sent < DateTime.toEpochMillis(turnEndedAt)) return false;
    return agents.some(
      (agent) =>
        agent.started !== null &&
        agent.started <= sent &&
        (isOrchestrationV2WorkActive(agent.status) || (agent.ended !== null && agent.ended > sent)),
    );
  }
  function start(
    id: string,
    runId: RunId | null,
    title: string,
    attribution: PromptTurn["attribution"],
    message?: PromptMessage,
  ) {
    current = {
      id,
      runId,
      title,
      attribution,
      moved: message ? isThreadMoveMessage(message) : false,
      titleIsPrompt:
        !!message &&
        title.length > 0 &&
        title === message.text.trim() &&
        !message.attachments?.length &&
        !message.context &&
        !message.linkedSender &&
        !message.senderThreadId &&
        (attribution === null || attribution === "agent") &&
        !isCompactionCommandMessage(message) &&
        options.workflowOpening?.messageId !== message.id &&
        !/[`*_~[\]<>]|https?:\/\//u.test(title),
      providerInstanceId: runId ? runs.get(runId)?.modelSelection.instanceId : undefined,
      switched: false,
      steps: [],
      command: "",
      runningCommand: false,
      commandWake: null,
      report: "",
      threadId: null,
      runIds: [],
      responseRunId: runId,
      reply: undefined,
      renders: undefined,
      startedMs: undefined,
      endedMs: 0,
      status: undefined,

      models: new Set(),
      agents: new Map(),
      agentReports: new Map(),
      commands: 0,
      partial: false,
      errors: [],
      steers: 0,
      pendingSteer: false,
      endOrdinal: undefined,
    };
    recordRun(runId);
  }
  function record(
    projected: OrchestrationV2ProjectedTurnItem | undefined,
    id: string,
    entry?: WorkLogPresentationEntry,
  ) {
    const item = projected?.item;
    if (!item) return;
    if (
      current &&
      compactRunId &&
      item.runId === compactRunId &&
      item.type === "compaction" &&
      renderedIds?.has(id)
    ) {
      current.id = id;
    }
    if (item.type === "notification" && item.runId && item.runId !== current?.responseRunId) {
      const resumed = runs.get(item.runId)?.manualContinuationOfRunId;
      if (resumed && current?.runIds.includes(resumed)) {
        resumeRun(item.runId);
      } else if (
        (startedByRun(item) && current?.runIds.includes(item.sourceRunId)) ||
        (current?.runId && wakes.matches(item, current.runId))
      ) {
        recordRun(item.runId);
      } else {
        finish();
        if (runs.has(item.runId) || options.latestRun?.runId === item.runId) {
          start(id, item.runId, compactTitle(item.summary), "t3code");
          if (current && item.source.kind === "command") current.commandWake = item.outcome;
        } else {
          starts.set(id, null);
        }
      }
    }
    if (!current) return;
    if (
      item.type === "system_notice" ||
      item.type === "error" ||
      (item.type.endsWith("_request") && isOrchestrationV2WorkActive(item.status))
    ) {
      standalone.add(id);
    }
    if (item.type === "error" || entry?.tone === "error") {
      current.errors.push(id);
      if (entry) current.errors.push(entry.id);
    }
    if (item.status === "completed" && (entry || item.type === "dynamic_tool")) {
      const explicit =
        item.type === "dynamic_tool" ? viewedImagePreviewPath(item.viewedImagePath) : undefined;
      const path =
        explicit ??
        (entry && (entry.viewedImagePath || viewedImagePreviewPath(entry.detail))
          ? workEntryViewedImagePath(entry)
          : null);
      if (path) {
        (current.screenshots ??= new Map()).set(path, { path, pending: false });
      } else if (item.type === "dynamic_tool") {
        const count =
          item.outputImageCount ??
          (item.outputOmitted ? 0 : toolOutputImageBlocks(item.output).length);
        for (let index = 0; index < Math.min(count, MAX_TOOL_OUTPUT_IMAGES); index++) {
          const resource = {
            _tag: "tool-output-image" as const,
            threadId: projected.sourceThreadId,
            itemId: projected.sourceItemId,
            index,
          };
          (current.screenshots ??= new Map()).set("output:" + resource.itemId + ":" + index, {
            resource,
          });
        }
      }
    }
    if (item.type === "user_message" && item.startedAt) {
      current.startedMs ??= DateTime.toEpochMillis(item.startedAt);
    }
    if (item.id === options.revealId) revealed = current.id;
    if (item.type === "user_message" && item.freshContext) current.titleIsPrompt = false;
    current.threadId ??= item.threadId;
    current.endOrdinal = item.deferredWork?.lastOrdinal ?? item.ordinal;
    if (item.deferredWork) current.partial = true;
    if (item.type === "command_execution" && item.status !== "pending" && item.status !== "idle")
      current.commands++;
    if (item.runId === current.responseRunId) {
      if (item.type === "todo_list" && item.steps.length && (!item.runId || !plans.has(item.runId)))
        current.steps = item.steps;
      if (item.type === "assistant_message" && !item.streaming) current.report = item.text;
      if (item.type === "command_execution" && item.status === "running" && !item.monitor) {
        current.command = brief(item.description) || current.command;
        current.runningCommand = true;
      }
    }
    if (item.type === "subagent") {
      if (current.runId) wakes.record(item, current.runId);
      const source = subagents.get(item.subagentId);
      const agent = promptAgent(item, source);
      const remote = agent.remoteChild;
      const key = remote ? `${remote.environmentId}:${remote.threadId}` : agent.subagentId;
      if (agent.ended) current.endedMs = Math.max(current.endedMs, agent.ended);
      // Several queued tasks can share one remote thread. A later cancellation must not hide its live task.
      const previous = current.agents.get(key);
      if (
        !previous ||
        !isOrchestrationV2WorkActive(previous.status) ||
        agentPriority(agent) <= agentPriority(previous)
      ) {
        current.agents.set(key, agent);
        if (isOrchestrationV2WorkActive(agent.status))
          current.agentReports.set(agent.subagentId, source?.progress || item.progress || "");
      }
    }
    if (item.type === "user_message" && item.modelSwitch) {
      const { from, to } = item.modelSwitch;
      const steer = isSteerMessage({ role: "user", inputIntent: item.inputIntent });
      // A steer can update the run's selection in place. Its first switch still records the original.
      if (item.runId === current.runId && !current.switched) {
        const initial = steer ? from : to;
        current.providerInstanceId = initial.instanceId;
        current.models = new Set([initial.model, ...current.models]);
        current.switched = true;
      }
      if (!steer) current.titleIsPrompt = false;
      current.models.add(to.model);
    }
    if (item.type === "handoff" && item.toModel) current.models.add(item.toModel);
  }
  for (const source of sources) {
    const message = source.message;
    if (message?.role === "user") {
      const joins = joinsWaitingPrompt(message, source.optimistic === true);
      if (joins || isSteerMessage(message)) {
        if (current) {
          if (joins) {
            keepSteerAnswer();
            recordRun(message.runId);
            current.joinedSteer = source.id;
          }
          current.steers++;
          current.reply = undefined;
          current.renders = undefined;
          current.lastSteer = message;
          steersById.set(source.id, promptPreview(message));
          current.pendingSteer ||=
            source.optimistic === true ||
            (source.projectedItem ?? message.projectedItem)?.item.status === "pending";
        }
      } else {
        finish();
        starts.set(source.id, null);
        const item = (source.projectedItem ?? message.projectedItem)?.item;
        if (
          item ||
          source.optimistic ||
          message.id === options.submittedMessageId ||
          (message.runId && runs.has(message.runId))
        ) {
          let headerId = source.id;
          // A compaction replaces its message with a divider, or the working row while active.
          compactRunId = isCompactionCommandMessage(message) ? message.runId : null;
          if (compactRunId) {
            renderedIds ??= new Set(rows.map((row) => row.id));
            if (!renderedIds.has(headerId)) {
              const divider = `compaction:${compactRunId}`;
              headerId = renderedIds.has(divider) ? divider : "working-indicator-row";
            }
          }
          const workflow =
            options.workflowOpening?.messageId === message.id ? options.workflowOpening : null;
          const title =
            (item?.type === "user_message" ? item.title?.trim() : undefined) || workflow?.name;
          start(
            headerId,
            message.runId,
            title ? compactTitle(title) : promptPreview(message),
            resolveUserMessagePresentation(message).attribution,
            message,
          );
          if (current && !item && message.runId === null) current.status = "preparing";
        }
      }
      if (message.id === options.submittedMessageId) submittedPrompt = current?.id;
    }
    if (
      current &&
      (source.kind === "html-render" || source.type === "html-render") &&
      source.runId === current.responseRunId
    ) {
      (current.renders ??= []).push(source.id);
    }
    const projected = source.projectedItem ?? source.entry?.projectedItem ?? message?.projectedItem;
    const item = projected?.item;
    if (current && message?.role === "assistant" && message.runId === current.responseRunId) {
      const reply = item?.type === "assistant_message" ? item : undefined;
      if (!message.streaming && !reply) current.report = message.text;
      // Resolve against the full transcript so expanding Activity never promotes a progress note.
      if (reply?.delivery !== "async") {
        const explicit = reply?.phase === "final_answer";
        const settled =
          !message.streaming && !reply?.streaming && (!reply || reply.status === "completed");
        const eligible = explicit ? settled || reply.streaming : settled && !reply?.phase;
        current.reply =
          eligible && (reply?.streaming || /\S/u.test(message.text))
            ? { id: source.id, messageId: message.id, explicit }
            : undefined;
      }
    }
    record(projected, source.id, source.entry);
    if (source.activities)
      for (const activity of source.activities)
        record(activity.projectedItem, source.id, activity.workEntry);
    if (
      options.revealId &&
      (source.id === options.revealId || source.itemId === options.revealId)
    ) {
      revealed = current?.id;
    }
  }
  finish();

  const result: Array<Row & PromptRow> = [];
  function decorate(row: Row, fields: PromptRow) {
    const cached = options.cache?.get(row);
    if (
      cached &&
      cached.promptPart === fields.promptPart &&
      cached.activityPart === fields.activityPart &&
      cached.promptSteer === fields.promptSteer &&
      cached.finalResponse === fields.finalResponse &&
      Equal.equals(cached.activityScreenshots, fields.activityScreenshots) &&
      cached.steerMarker === fields.steerMarker &&
      Equal.equals(cached.promptTurn, fields.promptTurn)
    )
      return cached;
    const decorated = { ...row, ...fields };
    options.cache?.set(row, decorated);
    return decorated;
  }
  // Each item stays independently virtualized. Its position tells the client which
  // edges to draw, even when the prompt itself has scrolled out of the viewport.
  for (let index = 0; index < rows.length;) {
    const header = rows[index++]!;
    const turn = starts.get(header.id);
    if (!turn) {
      result.push(header);
      continue;
    }
    const start = index;
    const gallery = galleries.get(header.id);
    const steers: Row[] = [];
    const answers = new Map<string, Row[]>();
    let firstActivity = -1;
    let lastActivity = -1;
    let beforeResponse = turn.expanded;
    let renders: Row[] | undefined;
    while (index < rows.length && !starts.has(rows[index]!.id)) {
      const row = rows[index]!;
      if (beforeResponse) {
        const answered = answers.get(steerAnswers.get(row.id) ?? "");
        if (finalRenders.has(row.id)) (renders ??= []).push(row);
        else if (steersById.has(row.id)) {
          steers.push(row);
          answers.set(row.id, []);
        } else if (answered) answered.push(row);
        else if (finalReplies.has(row.id)) beforeResponse = false;
        else {
          if (firstActivity === -1) firstActivity = index;
          lastActivity = index;
        }
      }
      index++;
    }
    const expanded = turn.expanded && start < index;
    const opening = steers.flatMap((steer) => [steer, ...answers.get(steer.id)!]);
    const galleryRow = opening.at(-1) ?? header;
    const screenshots: PromptRow = gallery
      ? {
          activityScreenshots: gallery,
          activityPart: rowPart(true, lastActivity === -1),
        }
      : {};
    result.push(
      decorate(header, {
        promptTurn: turn,
        promptPart: expanded ? "first" : "only",
        ...(galleryRow === header ? screenshots : {}),
      }),
    );
    if (!expanded) {
      for (let i = start; i < index; i++) {
        const row = rows[i]!;
        if (standalone.has(row.id) || options.keepVisible?.(row, resolvedErrors)) result.push(row);
      }
      continue;
    }
    let remaining = index - start;
    for (const row of opening) {
      result.push(
        decorate(row, {
          ...(galleryRow === row ? screenshots : {}),
          ...(steersById.has(row.id) ? { promptSteer: true } : {}),
          promptPart: --remaining ? "middle" : "last",
        }),
      );
    }
    // Published HTML belongs beside the answer even when expanding Activity reveals
    // more commands between the render and the final text.
    function appendRenders() {
      if (!renders) return;
      for (const render of renders) {
        result.push(
          decorate(render, {
            promptPart: --remaining ? "middle" : "last",
            ...(render === renders[0] ? { finalResponse: true } : {}),
            ...(marker === undefined ? {} : { steerMarker: marker }),
          }),
        );
        marker = undefined;
      }
      renders = undefined;
    }
    // Keep the full steer beside the prompt, and its position in the virtualized work log.
    let marker: string | undefined;
    for (let i = start; i < index; i++) {
      const row = rows[i]!;
      const steer = steersById.get(row.id);
      if (steer !== undefined) {
        marker = marker === undefined ? steer : marker + " · " + steer;
        continue;
      }
      if (opening.includes(row)) {
        marker = undefined;
        continue;
      }
      if (renders && finalRenders.has(row.id)) continue;
      const reply = finalReplies.has(row.id);
      const heading = reply && !renders;
      if (reply) appendRenders();
      result.push(
        decorate(row, {
          promptPart: --remaining ? "middle" : "last",
          ...(i <= lastActivity
            ? { activityPart: rowPart(!gallery && i === firstActivity, i === lastActivity) }
            : {}),
          ...(heading ? { finalResponse: true } : {}),
          ...(marker === undefined ? {} : { steerMarker: marker }),
        }),
      );
      marker = undefined;
    }
    appendRenders();
  }
  return { rows: result, revealed, submittedPrompt, latestPrompt };
}
