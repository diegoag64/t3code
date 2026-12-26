import { useAtomValue } from "@effect/atom-react";
import {
  createPromptTitleBackfill,
  promptBackfillLabels,
} from "@t3tools/client-runtime/state/prompt-title-backfill";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useMessages } from "gt-react";
import { useState, useSyncExternalStore } from "react";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { useSettingsScope } from "./SettingsScopeContext";
import { SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";

export function PromptTitleSettings() {
  const { connectedEnvironments } = useSettingsScope();
  const setting = useSearchableSetting();
  const supported = connectedEnvironments.filter(
    (target) => target.serverConfig?.environment.capabilities.promptTitleBackfill,
  );
  if (!supported.length) return null;
  return (
    <SettingsRow serverScoped {...setting("prompt-titles")}>
      {supported.map(({ environmentId, label }) => (
        <EnvironmentTitles
          key={environmentId}
          environmentId={environmentId}
          label={supported.length > 1 ? label : ""}
        />
      ))}
    </SettingsRow>
  );
}

function EnvironmentTitles({
  environmentId,
  label,
}: {
  environmentId: EnvironmentId;
  label: string;
}) {
  const allowed = useAtomValue(serverEnvironment.promptTitleBackfill.permissionAtom(environmentId));
  const send = useAtomCommand(serverEnvironment.promptTitleBackfill, { reportFailure: false });
  const [controller] = useState(() =>
    createPromptTitleBackfill((input) => send({ environmentId, input })),
  );
  const view = useSyncExternalStore(
    allowed ? controller.subscribe : disabledSubscription,
    controller.getSnapshot,
  );
  const {
    action,
    label: button,
    description,
    cancel,
    disabled,
  } = promptBackfillLabels(view, useMessages());
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
      <div
        className="min-w-0 flex-1 basis-48 text-xs leading-normal text-muted-foreground"
        aria-live="polite"
      >
        {label && <span className="block font-medium text-foreground">{label}</span>}
        {description}
        {view.status && view.status.total > 0 && view.status.phase !== "ready" && (
          <progress
            aria-label={description}
            className="mt-2 block h-1 w-full max-w-xs appearance-none overflow-hidden rounded-full bg-muted [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary"
            max={view.status.total}
            value={view.status.processed}
          />
        )}
      </div>
      <div className="flex gap-2">
        {cancel && (
          <Button
            size="sm"
            variant="ghost"
            disabled={disabled || !allowed}
            onClick={() => void controller.run("cancel")}
          >
            {cancel}
          </Button>
        )}
        <Button
          size="sm"
          variant={action === "start" ? "default" : "outline"}
          disabled={!allowed || disabled}
          onClick={() => void controller.run(action)}
        >
          {button}
        </Button>
      </div>
    </div>
  );
}
const disabledSubscription = () => () => {};
