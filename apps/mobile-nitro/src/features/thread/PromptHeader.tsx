import {
  subagentThreadTarget,
  type SubagentThreadTarget,
} from "@t3tools/client-runtime/state/thread-subagents";
import { type StackNavigationProp, useNavigation } from "nitro-ui-navigation";
import type { DetailRoutes } from "../../routes.ts";
import { useLinkedThreadReach } from "./ThreadAgentsScreen.tsx";
import { useState } from "react";
import { useThreadRunControls } from "../../state/threadRun.ts";
import { useElapsedClock } from "../../lib/useSecondClock.ts";
import { ProviderDriverKind, type ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { isOrchestrationV2WorkActive } from "@t3tools/contracts/orchestrationV2";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { SubagentProviderMark, useSubagentProvider } from "./SubagentMeta.tsx";
import {
  finalResponseLabel,
  promptResumes,
  resumePromptLabel,
  promptFileCount,
  mobilePromptDetails,
  promptTurnInProgress,
  type PromptAgent,
  type PromptTurn,
} from "@t3tools/client-runtime/work-log/prompt-turns";
import type { ThreadFeedEntry } from "@t3tools/client-runtime/work-log/thread-feed";
import type { ReactNode } from "react";
import { flattenThemeColor, themeColorWithAlpha } from "@t3tools/shared/mobileTheme";
import { formatMessageTimestamp } from "@t3tools/shared/messageTimestamp";
import { type Corner, Text, View } from "nitro-ui-renderer";
import { useMessages } from "../../i18n/messages.ts";
import { ActivityIndicator } from "../../ui/ActivityIndicator.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";

function rowCorners(part: ThreadFeedEntry["activityPart"]): { maskedCorners?: Corner[] } {
  return part === "first"
    ? { maskedCorners: ["topLeft", "topRight"] }
    : part === "last"
      ? { maskedCorners: ["bottomLeft", "bottomRight"] }
      : {};
}
export function PromptActivity({
  part,
  children,
}: {
  part: ThreadFeedEntry["activityPart"];
  children: ReactNode;
}) {
  const theme = useTheme();
  if (!part) return children;
  return (
    <View
      layout={{ marginHorizontal: 8 }}
      style={{
        background: theme.screen,
        cornerRadius: part === "middle" ? 0 : 8,
        ...rowCorners(part),
      }}
    >
      {children}
    </View>
  );
}

export function PromptFrame({
  entry,
  children,
  linked,
}: {
  entry: ThreadFeedEntry;
  children: ReactNode;
  linked?: boolean;
}) {
  const theme = useTheme();
  const m = useMessages();
  const part = entry.promptPart;
  if (!part) return linked ? <View layout={{ marginBottom: 12 }}>{children}</View> : children;
  const top = part === "first" || part === "only";
  const bottom = part === "last" || part === "only";
  const corners = rowCorners(part);
  const background = theme.card;
  return (
    <View
      layout={{
        marginHorizontal: linked ? 0 : 8,
        marginTop: top ? 8 : 0,
        marginBottom: bottom ? 8 : 0,
        paddingHorizontal: 1,
        paddingTop: top ? 1 : 0,
        paddingBottom: bottom ? 1 : 0,
      }}
      style={{ background: theme.border, cornerRadius: top || bottom ? 12 : 0, ...corners }}
    >
      <View
        layout={
          linked && !entry.promptTurn
            ? { padding: 10 }
            : bottom && entry.activityPart
              ? { paddingBottom: 8 }
              : undefined
        }
        style={{ background, cornerRadius: top || bottom ? 11 : 0, ...corners }}
      >
        <PromptActivity part={linked || entry.activityScreenshots ? undefined : entry.activityPart}>
          {entry.steerMarker !== undefined &&
            (linked || entry.type !== "run-fold" || entry.agentsOnly) && (
              <Text
                numberOfLines={1}
                fontSize={12}
                color={theme.muted}
                layout={{ marginHorizontal: 10, marginVertical: 6 }}
              >
                ↪ {entry.steerMarker}
              </Text>
            )}
          {entry.finalResponse && (
            <View
              layout={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                marginHorizontal: 14,
                marginTop: 12,
                marginBottom: 8,
              }}
            >
              <Icon name="text.bubble" size={14} color={theme.primaryText} />
              <Text fontSize={13} fontWeight="medium" color={theme.muted}>
                {m(finalResponseLabel)}
              </Text>
            </View>
          )}
          {children}
        </PromptActivity>
      </View>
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
  openAgentThread,
  onToggle,
  onResume = null,
}: {
  environmentId: EnvironmentId;
  entry: ThreadFeedEntry;
  turn: PromptTurn;
  openAgentThread?: (target: SubagentThreadTarget, title: string) => void;
  onToggle: (id: string) => void;
  onResume?: (() => Promise<void>) | null;
}) {
  const theme = useTheme();
  const m = useMessages();
  const navigation = useNavigation<StackNavigationProp<DetailRoutes>>();
  const reach = useLinkedThreadReach(environmentId, openAgentThread ? turn.agentProviders : []);
  const source = turn.runSource?.threadId;
  const nowMs = useElapsedClock(turn.liveStartedAtMs);
  const { icon, summary, title, visibleAgents, visibleChanges, agents, duration } =
    mobilePromptDetails(turn, m, environmentId, nowMs);
  return (
    <>
      <Pressable
        onPress={() => onToggle(entry.id)}
        layout={{
          flexDirection: "row",
          minHeight: 44,
          gap: 8,
          padding: 12,
          alignItems: "flex-start",
        }}
        style={{
          background: turn.expanded
            ? theme.card
            : flattenThemeColor(themeColorWithAlpha(theme.muted, 0.05), theme.card),
          cornerRadius: 11,
          ...(turn.expanded ? { maskedCorners: ["topLeft", "topRight"] as Corner[] } : {}),
        }}
      >
        {promptTurnInProgress(turn) ? (
          <ActivityIndicator layout={{ width: 16, height: 16 }} />
        ) : (
          <Icon
            name={icon}
            size={16}
            color={
              turn.status === "completed"
                ? theme.done
                : turn.status === "failed"
                  ? theme.danger
                  : icon === "stop.fill" || !turn.status
                    ? theme.muted
                    : theme.primaryText
            }
          />
        )}
        <View layout={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View layout={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <Text
              fontSize={16}
              fontWeight="medium"
              color={theme.foreground}
              numberOfLines={turn.expanded ? undefined : 2}
              layout={{ flex: 1, minWidth: 0 }}
            >
              {title}
            </Text>
            {duration ? (
              <Text fontSize={13} color={theme.muted}>
                {duration}
              </Text>
            ) : null}
            <Icon
              name={turn.expanded ? "chevron.down" : "chevron.right"}
              size={14}
              color={theme.iconSubtle}
            />
          </View>
          <View layout={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
            {turn.providerInstanceId ? (
              <View
                layout={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  minWidth: 0,
                  flexShrink: 1,
                }}
              >
                <ProviderMark environmentId={environmentId} instanceId={turn.providerInstanceId} />
                <Text
                  numberOfLines={1}
                  fontSize={13}
                  color={theme.muted}
                  layout={{ flexShrink: 1 }}
                >
                  {turn.models}
                </Text>
              </View>
            ) : null}
            {summary ? (
              <Text fontSize={13} color={theme.muted}>
                {summary}
              </Text>
            ) : null}
            <Text fontSize={13} color={theme.muted}>
              {formatMessageTimestamp(entry.createdAt)}
            </Text>
          </View>
        </View>
      </Pressable>
      {source && (turn.changes.length > 0 || agents) ? (
        <View
          layout={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            paddingHorizontal: 12,
            paddingBottom: 4,
            gap: 6,
          }}
        >
          {agents ? (
            <>
              <Text fontSize={12} color={theme.muted}>
                {agents}
              </Text>
              {visibleAgents.map((agent) => {
                const target = subagentThreadTarget(
                  agent,
                  environmentId,
                  reach.ownConnection,
                  reach.isLinked,
                );
                return (
                  <Pressable
                    key={agent.subagentId}
                    disabled={!target || !openAgentThread}
                    onPress={() => {
                      if (target) openAgentThread?.(target, agent.title);
                    }}
                    layout={{ padding: 5, flexDirection: "row", alignItems: "center", gap: 3 }}
                  >
                    <ProviderMark
                      environmentId={environmentId}
                      instanceId={agent.providerInstanceId}
                      agent={agent}
                    />
                    <View
                      layout={{ width: 5, height: 5 }}
                      style={{
                        cornerRadius: 2.5,
                        background:
                          agent.status === "completed"
                            ? theme.done
                            : agent.status === "failed"
                              ? theme.danger
                              : isOrchestrationV2WorkActive(agent.displayStatus)
                                ? theme.primaryText
                                : theme.muted,
                      }}
                    />
                  </Pressable>
                );
              })}
            </>
          ) : null}
          {visibleChanges.map((diff) => (
            <Pressable
              key={diff.runId}
              layout={{ paddingVertical: 5, flexDirection: "row", gap: 4 }}
              onPress={() =>
                navigation.push("ThreadReview", {
                  environmentId,
                  threadId: source,
                  turnCount: diff.turnCount,
                })
              }
            >
              <Text fontSize={12} color={theme.muted}>
                {turn.changes.length > 1 ? "#" + diff.turnCount + " · " : ""}
                {promptFileCount(diff.count, m)}
              </Text>
              {diff.additions > 0 && (
                <Text fontSize={12} color={theme.done}>
                  {"+" + diff.additions}
                </Text>
              )}
              {diff.deletions > 0 && (
                <Text fontSize={12} color={theme.danger}>
                  {"−" + diff.deletions}
                </Text>
              )}
            </Pressable>
          ))}
          {turn.changes.length > visibleChanges.length && (
            <Pressable onPress={() => onToggle(entry.id)} layout={{ padding: 5 }}>
              <Text fontSize={12} color={theme.muted}>
                {"+" + (turn.changes.length - visibleChanges.length)}
              </Text>
            </Pressable>
          )}
        </View>
      ) : null}
      {onResume && source && (turn.status === "failed" || turn.status === "interrupted") ? (
        <PromptResume
          threadRef={{ environmentId, threadId: source }}
          turn={turn}
          onResume={onResume}
        />
      ) : null}
    </>
  );
}

function PromptResume({
  threadRef,
  turn,
  onResume,
}: {
  threadRef: ScopedThreadRef;
  turn: PromptTurn;
  onResume: () => Promise<void>;
}) {
  const theme = useTheme();
  const m = useMessages();
  const { canResume, resumableRunId } = useThreadRunControls(threadRef);
  const [busy, setBusy] = useState(false);
  if (!canResume || !promptResumes(turn, resumableRunId)) return null;
  return (
    <View
      layout={{
        flexDirection: "row",
        justifyContent: "flex-end",
        paddingHorizontal: 12,
        paddingBottom: 10,
      }}
    >
      <Pressable
        disabled={busy}
        onPress={() => {
          setBusy(true);
          void onResume().finally(() => setBusy(false));
        }}
        layout={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 6,
        }}
        style={{
          background: flattenThemeColor(themeColorWithAlpha(theme.muted, 0.12), theme.card),
          cornerRadius: 8,
        }}
      >
        <Icon name="play.fill" size={12} color={busy ? theme.iconSubtle : theme.muted} />
        <Text fontSize={12} fontWeight="medium" color={busy ? theme.muted : theme.foreground}>
          {m(resumePromptLabel)}
        </Text>
      </Pressable>
    </View>
  );
}
