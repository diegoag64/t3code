import { QUICKSLOT_COLOR_HEX } from "@t3tools/client-runtime/quickslots";
import type { Quickslot, QuickslotColor } from "@t3tools/contracts/settings";
import { View } from "nitro-ui-renderer";

import { Pressable } from "../../ui/Pressable.tsx";
import type { ModelOption } from "../modelPicker/modelOptions.ts";

export function QuickslotSwatch(props: { readonly color: QuickslotColor }) {
  return (
    <View
      layout={{ width: 16, height: 16 }}
      style={{ background: QUICKSLOT_COLOR_HEX[props.color], cornerRadius: 4 }}
    />
  );
}

/** One colored square per saved model; pressing it adds that model's mention to the draft. */
export function ComposerQuickslots(props: {
  readonly slots: ReadonlyArray<Quickslot>;
  readonly options: ReadonlyArray<ModelOption>;
  readonly height: number;
  readonly enabled: boolean;
  readonly onInsert: (slot: Quickslot) => void;
}) {
  return props.slots.map((slot) => {
    const enabled =
      props.enabled &&
      props.options.some(
        ({ selection }) => selection.instanceId === slot.provider && selection.model === slot.model,
      );
    return (
      <Pressable
        key={`${slot.provider}/${slot.model}`}
        disabled={!enabled}
        onPress={() => props.onInsert(slot)}
        layout={{
          width: 28,
          height: props.height,
          alignItems: "center",
          justifyContent: "center",
        }}
        style={{ opacity: enabled ? 1 : 0.45 }}
      >
        <QuickslotSwatch color={slot.color} />
      </Pressable>
    );
  });
}
