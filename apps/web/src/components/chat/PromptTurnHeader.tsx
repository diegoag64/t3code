import { durationClock } from "@t3tools/client-runtime/clock";
import { tickTextContent } from "~/lib/tickTextContent";
import {
  goToTopLabel,
  promptResumes,
  resumePromptLabel,
  promptFileCount,
  type PromptDiff,
  type PromptAgent,
  livePromptDuration,
  promptTurnInProgress,
  promptTurnLabels,
  type PromptTurn,
} from "@t3tools/client-runtime/work-log/prompt-turns";
import { ProviderDriverKind, type ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { isOrchestrationV2WorkActive } from "@t3tools/contracts/orchestrationV2";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT, useMessages } from "gt-react";
import {
  ArrowUpToLineIcon,
  ChevronDownIcon,
  FilesIcon,
  Redo2Icon,
  ChevronRightIcon,
  CircleStopIcon,
  Clock3Icon,
  MessageSquareIcon,
  PlayIcon,
  TerminalIcon,
} from "lucide-react";
import { use } from "react";
import { cn } from "~/lib/utils";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";
import { formatDayAwareTimestamp } from "../../timestampFormat";
import { CircleAlertFilledIcon, CircleCheckFilledIcon } from "../Icons";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import { useProviderPresentation } from "./ProviderStartingIcon";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { SideThreadOpenIntent } from "@t3tools/client-runtime/side-thread";
import { useLinkedThreadOpener } from "../../state/linkedThreadView";
import { SideThreadsOpenContext, useSideThreadTrigger } from "../../hooks/useSideThreadTrigger";
import { useDiffPanelStore } from "../../diffPanelStore";
import { rightPanelHostRef, useRightPanelStore } from "../../rightPanelStore";
import { Button } from "../ui/button";
import { Menu, MenuTrigger, MenuPopup, MenuItem } from "../ui/menu";
import { subagentStatusVisual } from "./V2LifecycleRow";
import { TimelineRowCtx } from "./timelineRowContext";

const ACTION_CLASS_NAME =
  "pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-sm transition-colors hover:text-foreground focus-visible:outline-ring";

function ProviderMark({
  environmentId,
  instanceId,
  driver,
  onToggle,
  small = false,
}: {
  environmentId: EnvironmentId;
  instanceId: ProviderInstanceId;
  driver?: ProviderDriverKind | undefined;
  onToggle?: () => void;
  small?: boolean;
}) {
  const entry = useProviderPresentation(environmentId, instanceId);
  const name = entry?.displayName ?? instanceId;
  const mark = (
    <ProviderInstanceIcon
      driverKind={entry?.driver ?? driver ?? ProviderDriverKind.make(instanceId)}
      displayName={name}
      acpRegistryAgentId={entry?.acpRegistryAgentId}
      acpRegistryIconUrl={entry?.acpRegistryIconUrl}
      className="z-auto"
      iconClassName="size-3.5"
    />
  );
  if (small) return mark;
  return (
    <SharedTooltipTrigger
      label={name}
      render={
        <button
          type="button"
          tabIndex={-1}
          onClick={onToggle}
          aria-label={name}
          className="pointer-events-auto inline-flex shrink-0 cursor-pointer items-center"
        />
      }
    >
      {mark}
    </SharedTooltipTrigger>
  );
}

function AgentMark({
  agent,
  parent,
  menu = false,
}: {
  agent: PromptAgent;
  parent: ScopedThreadRef | null;
  menu?: boolean;
}) {
  if (parent && agent.remoteChild && !agent.childThreadId)
    return <RemoteAgentMark parent={parent} agent={agent} menu={menu} />;
  return <AgentButton parent={parent} agent={agent} menu={menu} />;
}
function RemoteAgentMark({
  agent,
  parent,
  menu,
}: {
  agent: PromptAgent;
  parent: ScopedThreadRef;
  menu: boolean;
}) {
  const linked = useLinkedThreadOpener(parent, agent.remoteChild, agent.title);
  return <AgentButton parent={parent} agent={agent} menu={menu} linked={linked} />;
}
function AgentButton({
  agent,
  parent,
  menu,
  linked,
}: {
  agent: PromptAgent;
  parent: ScopedThreadRef | null;
  menu: boolean;
  linked?: ReturnType<typeof useLinkedThreadOpener>;
}) {
  const { onOpenThread, activeThreadEnvironmentId } = use(TimelineRowCtx);
  const m = useMessages();
  const trigger = useSideThreadTrigger();
  const child = agent.childThreadId;
  const open =
    !use(SideThreadsOpenContext) || !parent
      ? null
      : child
        ? (intent: SideThreadOpenIntent) => onOpenThread(child, undefined, intent)
        : linked?.open;
  const visual = subagentStatusVisual(agent.displayStatus);
  const label = agent.title || agent.model || agent.providerInstanceId;
  const status = m(visual.label);
  const mark = (
    <span className="relative inline-flex shrink-0">
      <ProviderMark
        small
        environmentId={agent.remoteChild?.environmentId ?? activeThreadEnvironmentId}
        instanceId={agent.providerInstanceId}
        driver={agent.remoteChild ? undefined : agent.driver}
      />
      <span
        className={cn(
          "absolute -end-0.5 -bottom-0.5 size-1.5 rounded-full ring-1 ring-card",
          visual.dotClass,
        )}
      />
    </span>
  );
  const handlers = open ? trigger(open, { panel: !!child || linked?.mode === "linked" }) : {};
  const started = agent.started;
  const duration =
    started !== null && agent.ended !== null ? (
      formatDuration(Math.max(0, agent.ended - started), m)
    ) : started !== null && isOrchestrationV2WorkActive(agent.status) ? (
      <span
        ref={tickTextContent(
          (now) => livePromptDuration(started, now, activeThreadEnvironmentId, m),
          true,
          durationClock(started),
        )}
      />
    ) : null;
  const progress = agent.progress && agent.progress !== label ? agent.progress : null;
  if (menu)
    return (
      <MenuItem disabled={!open} {...handlers}>
        {mark}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate">{label}</span>
          {progress && <span className="truncate text-xs text-muted-foreground">{progress}</span>}
        </span>
        <span className="ms-auto flex shrink-0 flex-col items-end text-xs text-muted-foreground tabular-nums">
          {status}
          {duration && <span>{duration}</span>}
        </span>
      </MenuItem>
    );
  const tooltip = (
    <span className="flex max-w-64 flex-col gap-0.5">
      <span className="font-medium">{label}</span>
      <span>
        {[agent.model || agent.providerInstanceId, status].join(" · ")}
        {duration && <> · {duration}</>}
      </span>
      {progress && <span>{progress}</span>}
    </span>
  );
  const name = label + " · " + status;
  return (
    <SharedTooltipTrigger
      label={tooltip}
      render={
        open ? (
          <button
            type="button"
            aria-label={name}
            className="pointer-events-auto inline-flex size-5 cursor-pointer items-center justify-center rounded-sm transition-colors hover:bg-foreground/8 focus-visible:outline-ring"
            {...handlers}
          />
        ) : (
          <span
            role="img"
            aria-label={name}
            className="pointer-events-auto inline-flex size-5 items-center justify-center"
          />
        )
      }
    >
      {mark}
    </SharedTooltipTrigger>
  );
}
function PromptAgents({ turn, label }: { turn: PromptTurn; label: string }) {
  const { threadRef } = use(TimelineRowCtx);
  const agents = turn.agentProviders;
  const count = (
    <>
      <span className="sr-only @min-[26rem]/prompt:not-sr-only">{label}</span>
      <span aria-hidden className="@min-[26rem]/prompt:hidden">
        {turn.agents > 1 && promptTurnInProgress(turn) ? turn.finishedAgents + "/" : ""}
        {turn.agents}
        {turn.partial ? "+" : ""}
      </span>
    </>
  );
  return (
    <span data-prompt-action className="inline-flex shrink-0 items-center gap-1.5">
      <span className="-mx-0.75 inline-flex">
        {agents.slice(0, 3).map((agent) => (
          <AgentMark key={agent.subagentId} agent={agent} parent={threadRef} />
        ))}
      </span>
      {agents.length > 3 ? (
        <Menu>
          <MenuTrigger render={<button type="button" className={ACTION_CLASS_NAME} />}>
            {count}
            <ChevronDownIcon className="size-3" />
          </MenuTrigger>
          <MenuPopup width="content" className="w-80 max-w-[85vw]">
            {agents.map((agent) => (
              <AgentMark key={agent.subagentId} parent={threadRef} agent={agent} menu />
            ))}
          </MenuPopup>
        </Menu>
      ) : (
        count
      )}
    </span>
  );
}
function Delta({ diff }: { diff: PromptDiff }) {
  const m = useMessages();
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
      <span>{promptFileCount(diff.count, m)}</span>
      {diff.additions > 0 && (
        <span className="text-diff-addition-foreground">+{diff.additions}</span>
      )}
      {diff.deletions > 0 && (
        <span className="text-diff-deletion-foreground">−{diff.deletions}</span>
      )}
    </span>
  );
}
function PromptChanges({ changes }: { changes: readonly PromptDiff[] }) {
  const { threadRef, promptDiffReadOnly } = use(TimelineRowCtx);
  const gt = useGT();
  const diff = changes[0];
  if (!diff) return null;
  if (!threadRef || promptDiffReadOnly)
    return changes.length === 1 ? (
      <span className="inline-flex items-center gap-1.5">
        <FilesIcon className="size-3.5" aria-hidden />
        <Delta diff={diff} />
      </span>
    ) : (
      <SharedTooltipTrigger
        label={
          <span className="flex flex-col">
            {changes.map((item) => (
              <span key={item.runId}>
                {gt`Turn ${{ count: item.turnCount }}`} · <Delta diff={item} />
              </span>
            ))}
          </span>
        }
        render={<span className="pointer-events-auto inline-flex items-center gap-1.5" />}
      >
        <FilesIcon className="size-3.5" />
        {gt`Changes`} · {changes.length}
      </SharedTooltipTrigger>
    );
  const open = (item: PromptDiff) => {
    if (rightPanelHostRef(threadRef) !== threadRef) return;
    useDiffPanelStore.getState().selectTurnRepository(threadRef, item.runId, null);
    useRightPanelStore.getState().open(threadRef, "diff");
  };
  if (changes.length > 1)
    return (
      <Menu>
        <MenuTrigger render={<button type="button" className={ACTION_CLASS_NAME} />}>
          <FilesIcon className="size-3.5" aria-hidden />
          {gt`Changes`} · {changes.length}
          <ChevronDownIcon className="size-3" />
        </MenuTrigger>
        <MenuPopup width="content">
          {changes.map((item) => (
            <MenuItem key={item.runId} onClick={() => open(item)}>
              {gt`Turn ${{ count: item.turnCount }}`}
              <Delta diff={item} />
            </MenuItem>
          ))}
        </MenuPopup>
      </Menu>
    );
  const tooltip = (
    <span className="flex max-w-80 flex-col">
      <span>{gt`Turn ${{ count: diff.turnCount }}`}</span>
      {diff.paths.map((path) => (
        <span key={path} dir="ltr" className="truncate font-mono">
          {path}
        </span>
      ))}
      {diff.count > diff.paths.length && <span>+{diff.count - diff.paths.length}</span>}
    </span>
  );
  return (
    <SharedTooltipTrigger
      label={tooltip}
      render={<button type="button" className={ACTION_CLASS_NAME} onClick={() => open(diff)} />}
    >
      <FilesIcon className="size-3.5" aria-hidden />
      <Delta diff={diff} />
    </SharedTooltipTrigger>
  );
}
function PromptRunningIcon({ className }: { className?: string; "aria-hidden"?: boolean }) {
  return (
    <svg
      aria-hidden
      ref={observeVisibleAnimation}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      className={cn("motion-safe:visible-animate-spin", className)}
    >
      <circle cx="8" cy="8" r="6.5" className="opacity-20" />
      <path d="M8 1.5a6.5 6.5 0 0 1 6.5 6.5" />
    </svg>
  );
}

export function PromptTopButton({ rowId }: { rowId: string }) {
  const { onPromptTop } = use(TimelineRowCtx);
  const m = useMessages();
  const label = m(goToTopLabel);
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button
          type="button"
          size="xs"
          variant="ghost"
          aria-label={label}
          onClick={() => onPromptTop(rowId)}
        />
      }
    >
      <ArrowUpToLineIcon />
    </SharedTooltipTrigger>
  );
}

function PromptResumeButton() {
  const { onResumeRun } = use(TimelineRowCtx);
  const m = useMessages();
  return (
    <span data-prompt-action className="pointer-events-auto ms-auto -my-0.5 inline-flex">
      <Button
        type="button"
        size="xs"
        variant="outline"
        disabled={!onResumeRun}
        onClick={() => onResumeRun?.()}
      >
        <PlayIcon aria-hidden />
        {m(resumePromptLabel)}
      </Button>
    </span>
  );
}

export function PromptTurnHeader({
  id,
  createdAt,
  turn,
  docked = false,
}: {
  id: string;
  createdAt: string | null;
  turn: PromptTurn;
  docked?: boolean;
}) {
  const { onTogglePrompt, timestampFormat, activeThreadEnvironmentId, resumableRunId } =
    use(TimelineRowCtx);
  const m = useMessages();
  const labels = promptTurnLabels(turn, m);
  const start = turn.liveStartedAtMs;
  const done = turn.status === "completed";
  const stopped =
    turn.status === "interrupted" || turn.status === "cancelled" || turn.status === "rolled_back";
  const Status = !turn.status
    ? MessageSquareIcon
    : done
      ? CircleCheckFilledIcon
      : turn.status === "failed"
        ? CircleAlertFilledIcon
        : stopped
          ? CircleStopIcon
          : promptTurnInProgress(turn)
            ? PromptRunningIcon
            : Clock3Icon;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] @container/prompt">
      <div
        className={cn(
          "group/prompt relative col-start-1 row-start-1 grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-0.5 rounded-xl px-4 py-3 text-start transition-colors",
          !turn.expanded &&
            "border border-border not-has-[[data-prompt-action]:hover]:hover:bg-foreground/4",
          !turn.expanded &&
            (docked ? "rounded-b-none border-b-0 bg-(--prompt-surface)" : "bg-muted/25"),
        )}
      >
        <h3 className="col-span-3 grid grid-cols-subgrid">
          <button
            type="button"
            aria-expanded={turn.expanded}
            aria-label={[labels.title, labels.status, turn.progress?.label, turn.progress?.detail]
              .filter(Boolean)
              .join(" · ")}
            data-scroll-anchor-ignore
            data-thread-find-ignore={turn.titleIsPrompt ? undefined : true}
            onClick={(event) => {
              const selection = event.currentTarget.ownerDocument.getSelection();
              if (
                event.detail &&
                selection &&
                !selection.isCollapsed &&
                event.currentTarget.contains(selection.anchorNode)
              )
                return;
              onTogglePrompt(id);
            }}
            className="col-span-3 grid cursor-pointer grid-cols-subgrid items-start text-start after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
          >
            <Status
              aria-hidden
              className={cn(
                "mt-0.5 size-4",
                done
                  ? "text-success-foreground"
                  : turn.status === "failed"
                    ? "text-destructive"
                    : stopped || !turn.status
                      ? "text-icon-muted"
                      : "text-primary",
              )}
            />
            <span
              dir="auto"
              data-thread-find-text={turn.titleIsPrompt ? "true" : undefined}
              className={cn(
                "min-w-0 text-sm leading-5 font-medium wrap-anywhere",
                !turn.expanded && "line-clamp-2",
                turn.titleIsPrompt && "relative z-10 select-text",
              )}
            >
              {labels.title}
            </span>
            <span
              className="inline-flex items-center gap-2.5 text-xs leading-5 whitespace-nowrap text-muted-foreground tabular-nums"
              data-thread-find-ignore
            >
              <span>
                {start === null ? (
                  labels.duration
                ) : (
                  <span
                    ref={tickTextContent(
                      (nowMs) => livePromptDuration(start, nowMs, activeThreadEnvironmentId, m),
                      true,
                      durationClock(start),
                    )}
                  />
                )}
                {createdAt && (
                  <span className="hidden @min-[26rem]/prompt:inline">
                    {(start !== null || labels.duration) && (
                      <span aria-hidden className="mx-1.5">
                        ·
                      </span>
                    )}
                    {formatDayAwareTimestamp(createdAt, timestampFormat, undefined, undefined, m)}
                  </span>
                )}
              </span>
              <span
                aria-hidden
                className={cn(
                  "-m-1 rounded-sm p-1 text-icon-muted transition-colors group-not-has-[[data-prompt-action]:hover]/prompt:group-hover/prompt:text-foreground",
                  turn.expanded &&
                    "group-not-has-[[data-prompt-action]:hover]/prompt:group-hover/prompt:bg-foreground/8",
                )}
              >
                <ChevronRightIcon
                  className={cn(
                    "size-4 transition-transform motion-reduce:transition-none",
                    turn.expanded ? "rotate-90" : "rtl:-scale-x-100",
                  )}
                />
              </span>
            </span>
          </button>
        </h3>
        <span
          data-thread-find-ignore
          className={cn(
            "pointer-events-none relative col-span-2 col-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-5 text-muted-foreground tabular-nums",
            turn.expanded && turn.titleIsPrompt && "after:w-16",
          )}
        >
          <span
            className={cn(
              done && "sr-only",
              turn.status === "failed" && "text-destructive",
              turn.status === "running" && "text-foreground",
              turn.waitingOn.length > 0 && "max-w-72 min-w-0 truncate",
            )}
          >
            {turn.progress ? (
              <SharedTooltipTrigger
                disabled={!turn.progress.detail}
                label={turn.progress.detail}
                render={
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => onTogglePrompt(id)}
                    className="pointer-events-auto inline-flex max-w-48 cursor-pointer items-center gap-1.5 align-top"
                  />
                }
              >
                {turn.progress.label && (
                  <span className="shrink-0 text-primary">{turn.progress.label}</span>
                )}
                {turn.progress.detail && <span className="truncate">{turn.progress.detail}</span>}
              </SharedTooltipTrigger>
            ) : (
              labels.status
            )}
          </span>
          {turn.providerInstanceId || turn.models ? (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              {turn.providerInstanceId && (
                <ProviderMark
                  environmentId={activeThreadEnvironmentId}
                  onToggle={() => onTogglePrompt(id)}
                  instanceId={turn.providerInstanceId}
                />
              )}
              <SharedTooltipTrigger
                label={turn.models}
                render={
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => onTogglePrompt(id)}
                    className={cn(
                      "pointer-events-auto max-w-40 cursor-pointer truncate",
                      turn.providerInstanceId && "hidden @min-[26rem]/prompt:block",
                    )}
                  />
                }
              >
                {turn.models}
              </SharedTooltipTrigger>
            </span>
          ) : null}
          {labels.source && <span>{labels.source}</span>}
          {labels.agents && <PromptAgents label={labels.agents} turn={turn} />}
          {turn.changes?.length > 0 && (
            <span data-prompt-action className="inline-flex">
              <PromptChanges changes={turn.changes} />
            </span>
          )}
          {labels.commands && (
            <span className="inline-flex items-center gap-1.5">
              <TerminalIcon className="size-3.5" aria-hidden />
              <span className="sr-only @min-[30rem]/prompt:not-sr-only">{labels.commands}</span>
              <span aria-hidden className="@min-[30rem]/prompt:hidden">
                {turn.commands}
                {turn.partial ? "+" : ""}
              </span>
            </span>
          )}
          {labels.steered && (
            <SharedTooltipTrigger
              render={
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => onTogglePrompt(id)}
                  className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5"
                />
              }
              label={turn.lastSteer}
              disabled={!turn.lastSteer}
            >
              <Redo2Icon className="size-3.5 text-primary" aria-hidden />
              {labels.steered}
              {turn.steers > 1 && ` ×${turn.steers}`}
            </SharedTooltipTrigger>
          )}
          {promptResumes(turn, resumableRunId) && <PromptResumeButton />}
        </span>
      </div>
    </div>
  );
}
