import type { ComponentProps, CSSProperties } from "react";

import { cn } from "~/lib/utils";

function Shell({
  contextRow = false,
  promptDocked = false,
  quickslotCount = 0,
  className,
  style,
  ...props
}: ComponentProps<"div"> & {
  contextRow?: boolean;
  /** The tray's leading squares, which the workspace controls start after. */
  quickslotCount?: number;
  /** The latest prompt's card meets the top edge, so both read as one container. */
  promptDocked?: boolean;
}) {
  return (
    <div
      data-slot="composer-shell"
      data-context-row={contextRow || undefined}
      data-prompt-docked={promptDocked || undefined}
      className={cn(
        "@container/composer-surface group/composer-surface relative isolate mx-auto w-full max-w-(--chat-content-max-width)",
        "[--chat-composer-drawer-inset:1.375rem] [--chat-composer-glass-surface:var(--card)] [--chat-composer-outline:rgb(0_0_0/8%)] [--chat-composer-contrast-outline:color-mix(in_srgb,var(--chat-composer-outline),var(--foreground)_var(--appearance-contrast-border-boost))]",
        "dark:[--chat-composer-glass-surface:var(--surface-raised)] dark:[--chat-composer-highlight:rgb(255_255_255/3%)] dark:[--chat-composer-outline:color-mix(in_srgb,var(--color-white)_5%,transparent)]",
        "[html[data-theme-id]_&]:[--chat-composer-glass-surface:var(--app-theme-surface-raised)] [html[data-theme-id]_&]:[--chat-composer-outline:var(--app-theme-toolbar-border)]",
        "dark:[html[data-theme-id]:not([data-theme-id=t3-chat])_&]:[--chat-composer-highlight:color-mix(in_srgb,var(--app-theme-input)_12%,transparent)] dark:[html[data-theme-id]:not([data-theme-id=t3-chat])_&]:[--chat-composer-outline:color-mix(in_srgb,var(--app-theme-input)_30%,var(--background))]",
        "dark:[html[data-theme-id=t3-chat]_&]:[--chat-composer-highlight:color-mix(in_srgb,#432d48_12%,transparent)] dark:[html[data-theme-id=t3-chat]_&]:[--chat-composer-outline:#241e28]",
        "before:pointer-events-none before:absolute before:inset-0 before:z-0 before:rounded-2xl before:bg-(--chat-composer-glass-surface)/(--glass-opacity) before:glass-backdrop",
        "not-supports-[((backdrop-filter:blur(1px))_or_(-webkit-backdrop-filter:blur(1px)))]:before:bg-(--chat-composer-glass-surface)",
        "has-data-chat-composer-main-surface:before:hidden",
        "has-data-chat-composer-tray:[--chat-composer-tray:--spacing(9)]",
        "[--chat-composer-quickslot:--spacing(5)] pointer-coarse:[--chat-composer-quickslot:--spacing(7)]",
        // The card's own border runs on around the composer, and banners fill the width between them.
        "data-prompt-docked:[--chat-composer-contrast-outline:var(--border)]! data-prompt-docked:[--chat-composer-drawer-inset:0px]",
        className,
      )}
      style={
        {
          "--chat-composer-quickslots-width":
            quickslotCount === 0
              ? "0px"
              : `calc(${quickslotCount} * var(--chat-composer-quickslot) + 0.5rem)`,
          ...style,
        } as CSSProperties
      }
      {...props}
    />
  );
}

/** The active prompt's card shares the composer's color, so both read as one surface. */
export const dockedCardClassName =
  "[--prompt-surface:var(--card)] dark:[--prompt-surface:var(--surface-raised)] [html[data-theme-id]_&]:[--prompt-surface:var(--app-theme-surface-raised)]";

const outlineClasses =
  "after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-(--chat-composer-contrast-outline) dark:after:inset-shadow-2xs dark:after:inset-shadow-(color:--chat-composer-highlight)";

/** Draws the outline itself only around content that is not the prompt composer. */
function Host({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="composer-host"
      className={cn(
        "relative z-10 w-full rounded-2xl after:z-1 not-has-data-chat-composer-main-surface:shadow-composer has-data-chat-composer-main-surface:after:hidden dark:shadow-none!",
        "group-data-prompt-docked/composer-surface:rounded-t-none",
        outlineClasses,
        className,
      )}
      {...props}
    />
  );
}

export function composerMainSurfaceClassName(className?: string) {
  return cn(
    "group relative z-10 rounded-2xl p-px shadow-composer dark:shadow-none",
    "group-data-prompt-docked/composer-surface:rounded-t-none",
    outlineClasses,
    "after:bottom-(--chat-composer-tray,0px) after:z-20",
    // The top edge is the only divider between the card and the composer.
    "group-data-prompt-docked/composer-surface:after:inset-shadow-none",
    "before:pointer-events-none before:absolute before:inset-0 before:bottom-(--chat-composer-tray,0px) before:-z-1 before:rounded-[inherit] before:bg-(--chat-composer-glass-surface)/(--glass-opacity) before:glass-backdrop",
    "not-supports-[((backdrop-filter:blur(1px))_or_(-webkit-backdrop-filter:blur(1px)))]:before:bg-(--chat-composer-glass-surface)",
    "group-has-data-[composer-banner-surface=attached]/composer-surface:**:data-[chat-composer-mobile-collapsed=true]:min-h-[calc(1rem+1px)]",
    className,
  );
}

/** The quieter base the prompt sits on; it carries the model and workspace controls. */
function Tray({ className, children, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-chat-composer-tray="true"
      className={cn(
        // The outer surface adds the last pixel of the tray's height.
        "flex h-[calc(var(--chat-composer-tray)-1px)] min-w-0 items-center justify-end px-2",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-2 h-[calc(var(--chat-composer-tray)+1rem)] rounded-b-2xl border border-t-0 border-foreground/4 bg-background before:absolute before:inset-0 before:rounded-[inherit] before:bg-foreground/5"
      />
      {children}
    </div>
  );
}

/** Environment, worktree and branch: in the tray, or under the card while the composer has none. */
function ContextStrip({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="composer-context-strip"
      className={cn(
        "group/composer-context relative flex w-full items-center gap-2 overflow-x-clip px-2 text-muted-foreground",
        "group-not-has-data-chat-composer-tray/composer-surface:surface-glass group-not-has-data-chat-composer-tray/composer-surface:pt-2",
        "group-has-data-chat-composer-tray/composer-surface:h-(--chat-composer-tray)",
        className,
      )}
      {...props}
    />
  );
}

export const ComposerSurface = { Shell, Host, Tray, ContextStrip };
