import { useRef, useState } from "react";
import { observeResize } from "../../lib/observeResize";

// The attach column, the prompt's padding and the space after the actions.
const INLINE_PROMPT_CHROME_REM = 4;

function measureComposerMultilinePrompt(body: HTMLElement): boolean | null {
  const editor = body.querySelector<HTMLElement>('[data-testid="composer-editor"]');
  if (!editor || editor.clientWidth === 0) return null;

  // The width between the buttons, measured the same way in both layouts so they never alternate.
  const surface = body.parentElement;
  const actions = surface?.querySelector<HTMLElement>("[data-chat-composer-actions]");
  if (!surface || !actions) return null;
  const { ownerDocument } = editor;
  const view = ownerDocument.defaultView ?? window;
  const rem = Number.parseFloat(view.getComputedStyle(ownerDocument.documentElement).fontSize);
  const inlineWidth = surface.clientWidth - actions.offsetWidth - INLINE_PROMPT_CHROME_REM * rem;
  const lineHeight = Number.parseFloat(view.getComputedStyle(editor).lineHeight);
  const range = ownerDocument.createRange();
  range.selectNodeContents(editor);
  const height = range.getBoundingClientRect().height;
  if (height > lineHeight + 1) return true;
  // An empty paragraph has no text of its own to measure, only the editor's width.
  if (!editor.textContent) return false;
  // The paragraph fills the editor; only its contents have the text's own width.
  range.selectNodeContents(editor.firstElementChild ?? editor);
  return range.getBoundingClientRect().width > inlineWidth;
}

/** Whether the prompt wraps, and the ref callback that measures it on the composer body. */
export function useComposerMultilinePrompt(): readonly [
  boolean,
  (body: HTMLElement | null) => (() => void) | undefined,
] {
  const [isMultiline, setIsMultiline] = useState(false);
  const measuredMultiline = useRef(false);
  const observeBody = (body: HTMLElement | null) => {
    if (!body) return;
    const view = body.ownerDocument.defaultView ?? window;
    // Measuring reads layout, so one measurement per frame runs after all of the frame's DOM
    // writes instead of forcing a layout after each mutation.
    let frame: number | null = null;
    const measure = () => {
      if (frame !== null) return;
      frame = view.requestAnimationFrame(() => {
        frame = null;
        const next = measureComposerMultilinePrompt(body);
        if (next === null || next === measuredMultiline.current) return;
        measuredMultiline.current = next;
        setIsMultiline(next);
      });
    };
    measure();
    const editor = body.querySelector<HTMLElement>('[data-testid="composer-editor"]');
    const actions = body.parentElement?.querySelector<HTMLElement>("[data-chat-composer-actions]");
    const stopObserving = observeResize(
      [body, editor, actions].filter((element) => element != null),
      measure,
    );
    const mutationObserver = new MutationObserver(measure);
    mutationObserver.observe(body, { childList: true, characterData: true, subtree: true });
    return () => {
      if (frame !== null) view.cancelAnimationFrame(frame);
      stopObserving();
      mutationObserver.disconnect();
    };
  };
  return [isMultiline, observeBody] as const;
}
