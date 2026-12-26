import { QUICKSLOT_COLOR_HEX } from "@t3tools/client-runtime/quickslots";
import { formatComposerModelMention } from "@t3tools/client-runtime/composer-model-mentions";
import type { Quickslot, QuickslotColor } from "@t3tools/contracts/settings";
import { useGT } from "gt-react";

import type { ProviderInstanceEntry } from "~/providerInstances";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { getDisplayModelName } from "./providerIconUtils";

export function QuickslotSwatch({ color }: { color: QuickslotColor }) {
  return (
    <span
      aria-hidden
      className="size-3.5 rounded-sm inset-ring inset-ring-foreground/10"
      style={{ backgroundColor: QUICKSLOT_COLOR_HEX[color] }}
    />
  );
}

/** One colored square per saved model; pressing it types that model's mention at the caret. */
export function ComposerQuickslots({
  slots,
  entries,
  disabled,
  onInsert,
}: {
  slots: ReadonlyArray<Quickslot>;
  entries: ReadonlyArray<ProviderInstanceEntry>;
  disabled: boolean;
  onInsert: (mention: string) => void;
}) {
  const gt = useGT();
  if (slots.length === 0) return null;
  return (
    <div
      role="group"
      aria-label={gt`Quickslots`}
      data-chat-composer-quickslots="true"
      className="ms-1 me-auto flex shrink-0 items-center"
    >
      {slots.map((slot) => {
        const model = entries
          .find((entry) => entry.instanceId === slot.provider)
          ?.models.find((candidate) => candidate.slug === slot.model);
        const name = model ? getDisplayModelName(model) : slot.model;
        const blocked = disabled || model === undefined;
        return (
          <Tooltip key={`${slot.provider}/${slot.model}`}>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-micro"
                  className="w-(--chat-composer-quickslot) pointer-coarse:after:min-w-0"
                  aria-label={model ? gt`Insert ${{ name }}` : gt`${{ name }} is unavailable`}
                  aria-disabled={blocked || undefined}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => {
                    if (!blocked)
                      onInsert(`${formatComposerModelMention(slot.provider, slot.model)} `);
                  }}
                />
              }
            >
              <QuickslotSwatch color={slot.color} />
            </TooltipTrigger>
            <TooltipPopup side="top">{model ? name : gt`${{ name }} is unavailable`}</TooltipPopup>
          </Tooltip>
        );
      })}
    </div>
  );
}
