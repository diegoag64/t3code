import {
  subagentThreadTarget,
  type SubagentThreadTarget,
} from "@t3tools/client-runtime/state/thread-subagents";
import { StackActions, useNavigation } from "@react-navigation/native";
import { useLinkedThreadReach } from "../../state/linkedThread";
import { useOpenThreadInspector } from "./thread-inspector-navigation";
import { useOpenLinkedThreadRead } from "./useOpenLinkedThread";
import { getReviewSectionIdForCheckpoint } from "../review/reviewModel";
import { setReviewSelectedSectionIdForThread } from "../review/reviewState";
import { useState } from "react";
import { useVisibleElapsedClock } from "./use-visible-second-clock";
import { ProviderDriverKind, type ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { isOrchestrationV2WorkActive } from "@t3tools/contracts/orchestrationV2";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { SubagentProviderMark, useSubagentProvider } from "./SubagentRow";
import {
  finalResponseLabel,
  goToTopLabel,
  resumePromptLabel,
  promptFileCount,
  mobilePromptDetails,
  promptTurnInProgress,
  type PromptAgent,
  type PromptTurn,
} from "@t3tools/client-runtime/work-log/prompt-turns";
import type { ThreadFeedEntry } from "@t3tools/client-runtime/work-log/thread-feed";
import { useMessages } from "gt-react-native";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { type ColorValue, Platform, Pressable, View } from "react-native";
import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { useReduceMotionEnabled } from "../../lib/appState";

export function PromptActivity({
  part,
  children,
}: {
  part: ThreadFeedEntry["activityPart"];
  children: ReactNode;
}) {
  if (!part) return children;
  return (
    <View
      className={cn(
        "bg-screen",
        (part === "first" || part === "only") && "rounded-t-lg",
        (part === "last" || part === "only") && "rounded-b-lg",
      )}
    >
      {children}
    </View>
  );
}

export function PromptTopButton({
  onPress,
  tintColor,
  size,
}: {
  onPress: () => void;
  tintColor: ColorValue;
  size: { readonly button: number; readonly icon: number };
}) {
  const m = useMessages();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={m(goToTopLabel)}
      hitSlop={8}
      onPress={onPress}
      className="items-center justify-center active:opacity-60"
      style={{ width: size.button, height: size.button }}
    >
      <SymbolView name="arrow.up" size={size.icon} tintColor={tintColor} />
    </Pressable>
  );
}

function PromptResumeButton({ onResume }: { onResume: () => Promise<void> }) {
  const m = useMessages();
  const [busy, setBusy] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: busy }}
      disabled={busy}
      hitSlop={8}
      onPress={() => {
        setBusy(true);
        void onResume().finally(() => setBusy(false));
      }}
      className={cn(
        "mb-1.5 ms-auto flex-row items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 active:opacity-60",
        busy && "opacity-60",
      )}
    >
      <SymbolView name="play.fill" size={12} tintColorClassName="accent-foreground-muted" />
      <Text className="font-t3-medium text-xs text-foreground">{m(resumePromptLabel)}</Text>
    </Pressable>
  );
}

export function PromptFrame({
  entry,
  children,
  linked,
}: {
  entry: ThreadFeedEntry | undefined;
  children: ReactNode;
  linked?: boolean;
}) {
  const m = useMessages();
  const part = entry?.promptPart;
  if (!part) return linked ? <View className="mb-3">{children}</View> : children;
  return (
    <View
      className={cn(
        "-mx-2 border-x border-border bg-card",
        (part === "first" || part === "only") && "rounded-t-xl border-t",
        (part === "last" || part === "only") && "mb-2.5 rounded-b-xl border-b",
        !entry.promptTurn && !entry.promptSteer && "px-2",
        linked && !entry.promptTurn && "py-2",
        part === "last" && entry.activityPart && "pb-2",
      )}
    >
      <PromptActivity part={linked || entry.activityScreenshots ? undefined : entry.activityPart}>
        {entry.steerMarker !== undefined &&
          (linked || entry.type !== "run-fold" || entry.agentsOnly) && (
            <Text numberOfLines={1} className="px-2 py-1.5 text-xs text-foreground-muted">
              ↪ {entry.steerMarker}
            </Text>
          )}
        {entry.finalResponse && (
          <View className="mx-1 mb-2 mt-3 flex-row items-center gap-2">
            <SymbolView name="text.bubble" size={14} tintColorClassName="accent-primary-text" />
            <Text
              accessibilityRole="header"
              className="font-t3-medium text-sm text-foreground-muted"
            >
              {m(finalResponseLabel)}
            </Text>
          </View>
        )}
        {entry.type === "message" && entry.activityPart && !entry.activityScreenshots ? (
          <View className="px-2">{children}</View>
        ) : (
          children
        )}
      </PromptActivity>
    </View>
  );
}

function ProviderMark({
  environmentId,
  instanceId,
  agent,
}: {
  environmentId: EnvironmentId;
  instanceId: ProviderInstanceId;
  agent?: PromptAgent;
}) {
  const provider = useSubagentProvider(
    environmentId,
    agent ?? { providerInstanceId: instanceId, driver: ProviderDriverKind.make(instanceId) },
  );
  return <SubagentProviderMark provider={provider} size={agent ? 12 : 16} />;
}

export function PromptHeader({
  environmentId,
  entry,
  turn,
  time,
  readOnly = false,
  onToggle,
  onResume = null,
}: {
  environmentId: EnvironmentId;
  entry: ThreadFeedEntry;
  turn: PromptTurn;
  time: string;
  readOnly?: boolean;
  onToggle: (id: string) => void;
  onResume?: (() => Promise<void>) | null;
}) {
  const m = useMessages();
  const navigation = useNavigation();
  const reach = useLinkedThreadReach(environmentId, readOnly ? [] : turn.agentProviders);
  const inspector = useOpenThreadInspector();
  const linked = useOpenLinkedThreadRead();
  const source = turn.runSource ? { environmentId, threadId: turn.runSource.threadId } : null;
  const openAgent = (target: SubagentThreadTarget, title: string) => {
    if (!source) return;
    if (target.linked) {
      linked(target, target.linked, title, { source });
      return;
    }
    if (
      !inspector(source, {
        type: "thread",
        environmentId: target.environmentId,
        threadId: target.threadId,
      })
    )
      navigation.dispatch(
        StackActions.push("Thread", {
          environmentId: target.environmentId,
          threadId: target.threadId,
        }),
      );
  };
  const nowMs = useVisibleElapsedClock(turn.liveStartedAtMs);
  const { icon, summary, title, visibleAgents, visibleChanges, status, agents, duration } =
    mobilePromptDetails(turn, m, environmentId, nowMs);
  const reduceMotion = useReduceMotionEnabled();
  const spinning = promptTurnInProgress(turn) && !reduceMotion;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: turn.expanded }}
        accessibilityLabel={[
          title,
          turn.status === "completed" && status,
          turn.models,
          agents,
          summary,
          duration,
          time,
        ]
          .filter(Boolean)
          .join(", ")}
        onPress={() => onToggle(entry.id)}
        className={cn(
          "min-h-11 flex-row items-start gap-2 rounded-t-xl bg-muted/25 px-3 py-2.5 active:bg-muted/60",
          turn.expanded ? "bg-transparent" : "rounded-b-xl",
        )}
      >
        {spinning ? (
          <AppActivityIndicator
            accessible={false}
            size={Platform.OS === "android" ? 16 : "small"}
            colorClassName="accent-primary-text"
            style={{
              width: 16,
              height: 16,
              transform: Platform.OS === "android" ? undefined : [{ scale: 0.8 }],
            }}
          />
        ) : (
          <SymbolView
            name={icon}
            size={16}
            tintColorClassName={
              turn.status === "completed"
                ? "accent-adaptive-emerald-700-300"
                : turn.status === "failed"
                  ? "accent-danger-foreground"
                  : icon === "stop.fill" || !turn.status
                    ? "accent-foreground-muted"
                    : "accent-primary-text"
            }
          />
        )}
        <View className="min-w-0 flex-1 gap-1">
          <View className="flex-row items-center gap-2">
            <Text
              numberOfLines={turn.expanded ? undefined : 2}
              className="min-w-0 flex-1 font-t3-semibold text-base leading-5 text-foreground"
            >
              {title}
            </Text>
            {duration ? (
              <Text className="text-xs tabular-nums text-foreground-muted">{duration}</Text>
            ) : null}
            <SymbolView
              name={turn.expanded ? "chevron.down" : "chevron.right"}
              size={14}
              tintColorClassName="accent-foreground-muted"
            />
          </View>
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            {turn.providerInstanceId ? (
              <View className="min-w-0 max-w-full flex-row items-center gap-1">
                <ProviderMark environmentId={environmentId} instanceId={turn.providerInstanceId} />
                <Text numberOfLines={1} className="shrink text-xs text-foreground-muted">
                  {turn.models}
                </Text>
              </View>
            ) : null}
            {summary ? (
              <Text className="text-xs leading-4 text-foreground-muted">{summary}</Text>
            ) : null}
            <Text className="ms-auto text-xs tabular-nums text-foreground-muted">{time}</Text>
          </View>
        </View>
      </Pressable>
      {source && (turn.changes.length > 0 || agents || onResume) ? (
        <View className="flex-row flex-wrap items-center gap-1 px-3 pb-1">
          {agents ? (
            <>
              <Text className="text-xs text-foreground-muted">{agents}</Text>
              {visibleAgents.map((agent) => {
                const target = readOnly
                  ? null
                  : subagentThreadTarget(agent, environmentId, reach.ownConnection, reach.isLinked);
                return (
                  <Pressable
                    key={agent.subagentId}
                    accessibilityRole="link"
                    accessibilityLabel={agent.title}
                    disabled={!target}
                    onPress={() => {
                      if (target) openAgent(target, agent.title);
                    }}
                    className="flex-row items-center gap-1 p-2"
                  >
                    <ProviderMark
                      environmentId={environmentId}
                      instanceId={agent.providerInstanceId}
                      agent={agent}
                    />
                    <View
                      className={cn(
                        "size-1.5 rounded-full",
                        agent.status === "completed"
                          ? "bg-adaptive-emerald-700-300"
                          : agent.status === "failed"
                            ? "bg-danger-foreground"
                            : isOrchestrationV2WorkActive(agent.displayStatus)
                              ? "bg-primary-text"
                              : "bg-foreground-muted",
                      )}
                    />
                  </Pressable>
                );
              })}
            </>
          ) : null}
          {visibleChanges.map((diff) => (
            <Pressable
              key={diff.runId}
              accessibilityRole="button"
              className="py-1.5"
              onPress={() => {
                setReviewSelectedSectionIdForThread(
                  source,
                  getReviewSectionIdForCheckpoint({ checkpointTurnCount: diff.turnCount }),
                );
                navigation.navigate("ThreadReview", { ...source, turnCount: diff.turnCount });
              }}
            >
              <Text className="text-xs text-foreground-muted">
                {turn.changes.length > 1 ? "#" + diff.turnCount + " · " : ""}
                {promptFileCount(diff.count, m)}{" "}
                {diff.additions > 0 && (
                  <Text className="text-adaptive-emerald-700-300">+{diff.additions} </Text>
                )}
                {diff.deletions > 0 && (
                  <Text className="text-danger-foreground">−{diff.deletions}</Text>
                )}
              </Text>
            </Pressable>
          ))}
          {turn.changes.length > visibleChanges.length && (
            <Pressable onPress={() => onToggle(entry.id)} className="p-1.5">
              <Text className="text-xs text-foreground-muted">
                +{turn.changes.length - visibleChanges.length}
              </Text>
            </Pressable>
          )}
          {onResume && <PromptResumeButton onResume={onResume} />}
        </View>
      ) : null}
    </>
  );
}
