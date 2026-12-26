import { QUICKSLOT_COLOR_HEX } from "@t3tools/client-runtime/quickslots";
import type { Quickslot, QuickslotColor } from "@t3tools/contracts/settings";
import { useGT } from "gt-react-native";
import { Pressable, View } from "react-native";

import { cn } from "../../lib/cn";
import type { ModelOption } from "../../lib/modelOptions";

export function QuickslotSwatch(props: { readonly color: QuickslotColor }) {
  return (
    <View
      className="size-4 rounded border border-border-subtle"
      style={{ backgroundColor: QUICKSLOT_COLOR_HEX[props.color], borderCurve: "continuous" }}
    />
  );
}

/** One colored square per saved model; pressing it adds that model's mention to the draft. */
export function ComposerQuickslots(props: {
  readonly slots: ReadonlyArray<Quickslot>;
  readonly options: ReadonlyArray<ModelOption>;
  readonly disabled: boolean;
  readonly onInsert: (slot: Quickslot) => void;
}) {
  const gt = useGT();
  return props.slots.map((slot) => {
    const option = props.options.find(
      (candidate) =>
        candidate.selection.instanceId === slot.provider && candidate.slug === slot.model,
    );
    const disabled = props.disabled || option === undefined;
    const name = option?.label ?? slot.model;
    return (
      <Pressable
        key={`${slot.provider}/${slot.model}`}
        accessibilityRole="button"
        accessibilityLabel={option ? gt`Insert ${{ name }}` : gt`${{ name }} is unavailable`}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => props.onInsert(slot)}
        className={cn(
          "h-[44px] w-7 items-center justify-center active:opacity-60 android:h-[48px]",
          disabled && "opacity-45",
        )}
      >
        <QuickslotSwatch color={slot.color} />
      </Pressable>
    );
  });
}
