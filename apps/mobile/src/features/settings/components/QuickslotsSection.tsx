import { useAtomValue } from "@effect/atom-react";
import {
  addQuickslot,
  QUICKSLOT_COLOR_HEX,
  QUICKSLOT_COLOR_LABELS,
} from "@t3tools/client-runtime/quickslots";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { MAX_QUICKSLOTS, type Quickslot, QuickslotColor } from "@t3tools/contracts/settings";
import { useGT, useMessages } from "gt-react-native";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { SymbolView } from "../../../components/ui/AppSymbol";
import { AppText as Text } from "../../../components/ui/AppText";
import { ListActionRow } from "../../../components/ui/ListActionRow";
import { Menu } from "../../../components/ui/Menu";
import { buildModelOptions, groupByProvider, type ModelOption } from "../../../lib/modelOptions";
import { serverEnvironment } from "../../../state/server";
import { QuickslotSwatch } from "../../threads/ComposerQuickslots";
import { SettingsSection } from "./SettingsSection";

const slotOf = (option: ModelOption) => ({
  provider: option.selection.instanceId,
  model: option.slug,
});

export function QuickslotsSection(props: {
  readonly slots: ReadonlyArray<Quickslot>;
  readonly environmentId: EnvironmentId;
  readonly disabled: boolean;
  readonly managedReason: string | undefined;
  readonly trailing: ReactNode;
  readonly onChange: (slots: ReadonlyArray<Quickslot>) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { slots, disabled } = props;
  const config = useAtomValue(serverEnvironment.configValueAtom(props.environmentId));
  const known = buildModelOptions(config, null, undefined, null);
  const options = known.filter((option) => !option.isUnavailable);
  const holds = (slot: Quickslot, option: ModelOption) =>
    slot.provider === option.selection.instanceId && slot.model === option.slug;
  const replaceAt = (index: number, next: Partial<Quickslot>) =>
    props.onChange(
      slots.map((slot, candidate) => (candidate === index ? { ...slot, ...next } : slot)),
    );
  const added = addQuickslot(slots, options.map(slotOf));
  return (
    <SettingsSection
      title={gt`Quickslots`}
      footer={
        props.managedReason ??
        gt`Colored squares in the message box. Tap one to add its model to your prompt. Up to ${{ count: MAX_QUICKSLOTS }}.`
      }
      trailing={props.trailing}
    >
      {slots.map((slot, index) => {
        const option = known.find((candidate) => holds(slot, candidate));
        const name = option?.label ?? slot.model;
        // iOS keeps a disabled menu's rows selectable, so the handlers check again.
        const free = options.filter(
          (candidate) => holds(slot, candidate) || !slots.some((other) => holds(other, candidate)),
        );
        return (
          <View
            key={`${slot.provider}/${slot.model}`}
            className="min-h-14 flex-row items-center border-b border-border-subtle ps-1 pe-1"
          >
            <Menu
              accessible
              accessibilityRole="button"
              accessibilityLabel={gt`Color of ${{ name }}: ${{
                color: m(QUICKSLOT_COLOR_LABELS[slot.color]),
              }}`}
              title={gt`Choose a color`}
              actions={QuickslotColor.literals.map((color) => ({
                id: color,
                title: m(QUICKSLOT_COLOR_LABELS[color]),
                image: "square.fill",
                imageColor: QUICKSLOT_COLOR_HEX[color],
                state: color === slot.color ? "on" : "off",
                attributes: { disabled },
              }))}
              onPressAction={({ nativeEvent }) => {
                const color = QuickslotColor.literals.find(
                  (candidate) => candidate === nativeEvent.event,
                );
                if (color && !disabled) replaceAt(index, { color });
              }}
            >
              <View className="size-12 items-center justify-center">
                <QuickslotSwatch color={slot.color} />
              </View>
            </Menu>
            <View className="min-w-0 flex-1">
              <Menu
                accessible
                accessibilityRole="button"
                accessibilityLabel={gt`Model: ${{ name }}`}
                title={gt`Choose a model`}
                actions={groupByProvider(free).map((group) => ({
                  id: `provider:${group.providerKey}`,
                  title: group.providerLabel,
                  subactions: group.models.map((candidate) => ({
                    id: candidate.key,
                    title: candidate.label,
                    state: holds(slot, candidate) ? "on" : "off",
                    attributes: { disabled },
                  })),
                }))}
                onPressAction={({ nativeEvent }) => {
                  const next = free.find((candidate) => candidate.key === nativeEvent.event);
                  if (next && !disabled) replaceAt(index, slotOf(next));
                }}
              >
                <View className="min-h-14 flex-row items-center gap-2 py-3">
                  <Text textRole="body" className="shrink text-foreground" numberOfLines={1}>
                    {name}
                  </Text>
                  <Text
                    textRole="footnote"
                    className="min-w-0 flex-1 text-foreground-muted"
                    numberOfLines={1}
                  >
                    {option?.providerLabel ?? gt`Unavailable`}
                  </Text>
                  <SymbolView name="chevron.down" size={12} tintColorClassName="accent-chevron" />
                </View>
              </Menu>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt`Remove ${{ name }}`}
              disabled={disabled}
              onPress={() => props.onChange(slots.filter((_, candidate) => candidate !== index))}
              className="size-12 items-center justify-center active:opacity-60 disabled:opacity-45"
            >
              <SymbolView name="xmark" size={14} tintColorClassName="accent-icon" />
            </Pressable>
          </View>
        );
      })}
      <ListActionRow
        icon="plus"
        label={gt`Add quickslot`}
        disabled={disabled || added === slots}
        onPress={() => props.onChange(added)}
      />
    </SettingsSection>
  );
}
