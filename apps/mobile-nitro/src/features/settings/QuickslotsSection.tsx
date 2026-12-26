import { useAtomValue } from "@effect/atom-react";
import { addQuickslot, QUICKSLOT_COLOR_LABELS } from "@t3tools/client-runtime/quickslots";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { MAX_QUICKSLOTS, type Quickslot, QuickslotColor } from "@t3tools/contracts/settings";
import { msg } from "gt-i18n";
import { Text, View } from "nitro-ui-renderer";

import { useMessages } from "../../i18n/messages.ts";
import { serverEnvironment } from "../../state/server.ts";
import { GroupedSection } from "../../ui/Grouped.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { MenuOverlay } from "../../ui/MenuButton.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";
import { buildModelOptions, type ModelOption } from "../modelPicker/modelOptions.ts";
import { QuickslotSwatch } from "../thread/ComposerQuickslots.tsx";
import { ActionRow } from "./controls.tsx";

const slotOf = ({ selection }: ModelOption) => ({
  provider: selection.instanceId,
  model: selection.model,
});

export function QuickslotsSection(props: {
  readonly slots: ReadonlyArray<Quickslot>;
  readonly environmentId: EnvironmentId;
  readonly mixed: boolean;
  readonly disabled: boolean;
  readonly managedReason: string | undefined;
  readonly onChange: (slots: ReadonlyArray<Quickslot>) => void;
}) {
  const theme = useTheme();
  const m = useMessages();
  const { slots, disabled } = props;
  const options = buildModelOptions(
    useAtomValue(serverEnvironment.configValueAtom(props.environmentId)),
    null,
    null,
  );
  const title = m(msg("Quickslots"));
  const holds = (slot: Quickslot, { selection }: ModelOption) =>
    slot.provider === selection.instanceId && slot.model === selection.model;
  const replaceAt = (index: number, next: Partial<Quickslot>) =>
    props.onChange(
      slots.map((slot, candidate) => (candidate === index ? { ...slot, ...next } : slot)),
    );
  const added = addQuickslot(slots, options.map(slotOf));
  return (
    <GroupedSection
      title={props.mixed ? `${title} · ${m(msg("Mixed"))}` : title}
      footer={
        props.managedReason ??
        m(
          msg`Colored squares in the message box. Tap one to add its model to your prompt. Up to ${{ count: MAX_QUICKSLOTS }}.`,
        )
      }
    >
      {slots.map((slot, index) => {
        const option = options.find((candidate) => holds(slot, candidate));
        const free = options.filter(
          (candidate) => holds(slot, candidate) || !slots.some((other) => holds(other, candidate)),
        );
        return (
          <View
            key={`${slot.provider}/${slot.model}`}
            layout={{ flexDirection: "row", alignItems: "center", minHeight: 52, paddingLeft: 5 }}
          >
            <View
              layout={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
            >
              <QuickslotSwatch color={slot.color} />
              {disabled ? null : (
                <MenuOverlay
                  accessibilityTitle={m(msg("Choose a color"))}
                  items={QuickslotColor.literals.map((color) => ({
                    id: color,
                    title: m(QUICKSLOT_COLOR_LABELS[color]),
                    group: "",
                    on: color === slot.color,
                  }))}
                  onSelect={(id) => {
                    const color = QuickslotColor.literals.find((candidate) => candidate === id);
                    if (color) replaceAt(index, { color });
                  }}
                />
              )}
            </View>
            <View
              layout={{
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                minHeight: 52,
              }}
            >
              <Text
                fontSize={17}
                color={theme.foreground}
                numberOfLines={1}
                layout={{ flexShrink: 1 }}
              >
                {option?.label ?? slot.model}
              </Text>
              <Text fontSize={13} color={theme.muted} numberOfLines={1} layout={{ flex: 1 }}>
                {option?.providerLabel ?? m(msg("Unavailable"))}
              </Text>
              <Icon name="chevron.up.chevron.down" size={12} color={theme.chevron} />
              {disabled ? null : (
                <MenuOverlay
                  accessibilityTitle={m(msg("Choose a model"))}
                  items={free.map((candidate) => ({
                    id: candidate.key,
                    title: candidate.label,
                    group: candidate.providerLabel,
                    on: holds(slot, candidate),
                  }))}
                  onSelect={(id) => {
                    const next = free.find((candidate) => candidate.key === id);
                    if (next) replaceAt(index, slotOf(next));
                  }}
                />
              )}
            </View>
            <Pressable
              disabled={disabled}
              onPress={() => props.onChange(slots.filter((_, candidate) => candidate !== index))}
              layout={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
              style={{ opacity: disabled ? 0.45 : 1 }}
            >
              <Icon name="xmark" size={14} color={theme.icon} />
            </Pressable>
          </View>
        );
      })}
      <ActionRow
        icon="plus"
        title={m(msg("Add quickslot"))}
        disabled={disabled || added === slots}
        onPress={() => props.onChange(added)}
      />
    </GroupedSection>
  );
}
