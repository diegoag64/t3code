import type {
  PromptTitleBackfillInput,
  PromptTitleBackfillStatus,
} from "@t3tools/contracts/threadTitle";
import { msg, type M } from "gt-i18n";
import type { AtomCommandResult } from "./runtime.ts";

type View = { status: PromptTitleBackfillStatus | null; busy: boolean; error: boolean };
export const promptTitlesLabel = msg("Generate missing prompt titles");

export function promptBackfillLabels({ status, busy, error }: View, m: M) {
  const phase = status?.phase;
  const progress = status && status.total > 0 ? `${status.processed} / ${status.total}` : "";
  const failures = status?.failed ? `${m(msg("Failed"))} · ${status.failed}` : "";
  const description =
    error || phase === "failed"
      ? m(msg("Could not update prompt titles."))
      : phase === "ready"
        ? m(msg("Prompts to send to your text generation model")) + " · " + status?.total
        : phase === "scanning"
          ? m(msg("Checking active threads…"))
          : phase === "done" && !progress
            ? m(msg("No missing prompt titles."))
            : phase === "idle" || !status
              ? m(
                  msg(
                    "Preview untitled prompts in active threads. Generating titles uses your selected model.",
                  ),
                )
              : [
                  phase === "paused"
                    ? m(msg("Paused"))
                    : phase === "pausing"
                      ? m(msg("Pausing…"))
                      : phase === "done"
                        ? m(msg("Done"))
                        : m(msg("Generating titles…")),
                  progress,
                  failures,
                ]
                  .filter(Boolean)
                  .join(" · ");
  const action = error
    ? "status"
    : phase === "running"
      ? "pause"
      : phase === "paused"
        ? "resume"
        : phase === "ready"
          ? "start"
          : "preview";
  const label =
    action === "status"
      ? m(msg("Retry"))
      : action === "start"
        ? m(msg("Generate titles"))
        : action === "pause"
          ? m(msg("Pause"))
          : action === "resume"
            ? m(msg("Resume"))
            : m(msg("Preview"));
  return {
    description,
    action,
    label,
    cancel: phase === "ready" || phase === "paused" ? m(msg("Cancel")) : null,
    disabled: busy || (!error && (phase === "scanning" || phase === "pausing")),
  } as const;
}

// The worker belongs to the server. Only observe its progress while settings is open.
export function createPromptTitleBackfill(
  request: (
    input: PromptTitleBackfillInput,
  ) => Promise<AtomCommandResult<PromptTitleBackfillStatus, unknown>>,
) {
  let view: View = { status: null, busy: true, error: false };
  let notify: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let revision = 0;
  async function run(action: PromptTitleBackfillInput["action"]) {
    clearTimeout(timer);
    const id = ++revision;
    if (action !== "status") {
      view = { ...view, busy: true };
      notify?.();
    }
    const result = await request({
      action,
      ...(view.status ? { previewId: view.status.previewId } : {}),
    });
    if (id !== revision) return;
    const status = result._tag === "Success" ? result.value : null;
    view = { status, busy: false, error: !status };
    notify?.();
    if (status && ["scanning", "running", "pausing"].includes(status.phase))
      // oxlint-disable-next-line effecttsgo/global-timers -- React store subscriptions run outside the Effect runtime.
      timer = setTimeout(() => void run("status"), 1000);
  }
  return {
    getSnapshot: () => view,
    subscribe(listener: () => void) {
      notify = listener;
      void run("status");
      return () => {
        ++revision;
        clearTimeout(timer);
        notify = undefined;
      };
    },
    run,
  };
}
