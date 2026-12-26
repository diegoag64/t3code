import {
  addQuickslot,
  QUICKSLOT_COLOR_LABELS,
  type QuickslotModel,
} from "@t3tools/client-runtime/quickslots";
import { MAX_QUICKSLOTS, type Quickslot, QuickslotColor } from "@t3tools/contracts/settings";
import { T, useGT, useMessages, Var } from "gt-react";
import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { getCustomModelOptionsByInstance } from "../../modelSelection";
import { isProviderInstancePickerReady, providerInstanceEntriesFor } from "../../providerInstances";
import { useEnvironmentProvidersIgnoringCheckedAt } from "../../state/environments";
import { EMPTY_SERVER_PROVIDERS } from "../../state/server";
import { QuickslotSwatch } from "../chat/ComposerQuickslots";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import {
  SETTINGS_PICKER_TRIGGER_CLASSNAME,
  SettingResetButton,
  SettingsRow,
} from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useSettingsScope } from "./SettingsScopeContext";
import { useScopedModelDisabledReason } from "./useScopedModelAvailability";
import {
  useScopedSettings,
  useScopedSettingsMixed,
  useUpdateScopedSettings,
} from "./useScopedSettings";

export function QuickslotsRow() {
  const gt = useGT();
  const setting = useSearchableSetting();
  const { target } = useSettingsScope();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const mixed = useScopedSettingsMixed(["quickslots"]);
  const providersByEnvironment = useEnvironmentProvidersIgnoringCheckedAt();
  const providers =
    (target ? providersByEnvironment.get(target.environmentId) : undefined) ??
    EMPTY_SERVER_PROVIDERS;
  const entries = providerInstanceEntriesFor(providers, settings, target?.projectId ?? null);
  const modelOptions = getCustomModelOptionsByInstance(settings, providers);
  const disabledReason = useScopedModelDisabledReason("defaultModelSelection", settings, entries);

  const slots = settings.quickslots;
  const save = (quickslots: ReadonlyArray<Quickslot>) => updateSettings({ quickslots });
  const replaceAt = (index: number, next: Partial<Quickslot>) =>
    save(slots.map((slot, candidate) => (candidate === index ? { ...slot, ...next } : slot)));
  const isUsed = (candidate: QuickslotModel, except?: number) =>
    slots.some(
      (slot, index) =>
        index !== except && slot.provider === candidate.provider && slot.model === candidate.model,
    );
  const candidates = entries
    .filter(isProviderInstancePickerReady)
    .flatMap((entry) =>
      (modelOptions.get(entry.instanceId) ?? []).flatMap((option) =>
        option.isUnavailable || disabledReason(entry.instanceId, option.slug) !== null
          ? []
          : [{ provider: entry.instanceId, model: option.slug }],
      ),
    );
  const full = slots.length >= MAX_QUICKSLOTS;
  const canAdd = !full && candidates.some((candidate) => !isUsed(candidate));

  return (
    <SettingsRow
      {...setting("quickslots")}
      serverScoped
      settingKeys={["quickslots"]}
      mixed={mixed}
      description={gt`Colored squares under the message box. Click one to add its model to your prompt.`}
      resetAction={
        mixed || slots.length > 0 ? (
          <SettingResetButton
            ariaLabel={gt`Reset quickslots to default`}
            onClick={() => save([])}
          />
        ) : null
      }
    >
      <div className="flex flex-col gap-1.5 pt-3 pb-2">
        {slots.map((slot, index) => (
          <div
            key={`${slot.provider}/${slot.model}`}
            role="group"
            aria-label={gt`Quickslot ${{ number: index + 1 }}`}
            className="flex items-center gap-2"
          >
            <QuickslotColorPicker
              color={slot.color}
              number={index + 1}
              onChange={(color) => replaceAt(index, { color })}
            />
            <ProviderModelPicker
              environmentId={target?.environmentId ?? null}
              activeInstanceId={slot.provider}
              model={slot.model}
              lockedProvider={null}
              instanceEntries={entries}
              modelOptionsByInstance={modelOptions}
              triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
              getModelDisabledReason={(provider, model) =>
                isUsed({ provider, model }, index)
                  ? gt`Already in another quickslot`
                  : disabledReason(provider, model)
              }
              onInstanceModelChange={(provider, model) => {
                if (!isUsed({ provider, model }, index)) replaceAt(index, { provider, model });
              }}
            />
            <Button
              variant="ghost-muted"
              size="icon-sm"
              className="ms-auto"
              aria-label={gt`Remove quickslot ${{ number: index + 1 }}`}
              onClick={() => save(slots.filter((_, candidate) => candidate !== index))}
            >
              <XIcon />
            </Button>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <Button
            variant="ghost-muted"
            size="compact"
            disabled={!canAdd}
            onClick={() => save(addQuickslot(slots, candidates))}
          >
            <PlusIcon />
            <T>Add quickslot</T>
          </Button>
          {full ? (
            <span className="text-xs text-muted-foreground">
              <T>
                Up to <Var>{MAX_QUICKSLOTS}</Var> quickslots
              </T>
            </span>
          ) : null}
        </div>
      </div>
    </SettingsRow>
  );
}

function QuickslotColorPicker(props: {
  color: QuickslotColor;
  number: number;
  onChange: (color: QuickslotColor) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={gt`Color of quickslot ${{ number: props.number }}: ${{
              color: m(QUICKSLOT_COLOR_LABELS[props.color]),
            }}`}
          />
        }
      >
        <QuickslotSwatch color={props.color} />
      </PopoverTrigger>
      <PopoverPopup align="start" padding="none" aria-label={gt`Choose a color`}>
        <div className="grid grid-cols-4 gap-1 p-1.5">
          {QuickslotColor.literals.map((color) => (
            <Button
              key={color}
              variant="ghost"
              size="icon-sm"
              aria-label={m(QUICKSLOT_COLOR_LABELS[color])}
              aria-pressed={color === props.color}
              data-pressed={color === props.color ? "" : undefined}
              onClick={() => {
                props.onChange(color);
                setOpen(false);
              }}
            >
              <QuickslotSwatch color={color} />
            </Button>
          ))}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
