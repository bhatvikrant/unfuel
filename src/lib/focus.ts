/**
 * Keyboard focus for an overlay that is opened from state, so has no trigger of its own: when one closed, Radix had
 * nothing to give focus back to, it was left on <body>, and the next Tab started the page again.
 */
import { useLayoutEffect, useRef } from "react";

// not text fields: focus from a script raises a phone's keyboard
const CONTROLS = 'a[href], button, [tabindex]:not([tabindex="-1"])';

// What was pressed last, by mouse, finger or key: each ends in a click. Not `document.activeElement`: in WebKit a click does not focus a button.
let pressed: Element | null = null;
document.addEventListener("click", (e) => { pressed = e.target instanceof Element ? e.target : null; }, true);

/** Focus goes to the first of these that takes it (one that is gone, hidden or disabled does not), the page staying where it is. */
function give(tries: (HTMLElement | null | undefined)[]) {
  const i = tries.findIndex((x) => { x?.focus({ preventScroll: true }); return !!x && document.activeElement === x; });
  if (i < 0 || i === tries.length - 1) return; // none took it, or it is the last: nothing to go on to
  // it can still go, with focus on it: the server's answer to a delete comes after the confirm has closed. Then the next one.
  const watch = new MutationObserver(() => {
    if (document.activeElement === tries[i]) return;
    watch.disconnect();
    if (!tries[i]!.isConnected && document.activeElement === document.body) give(tries.slice(i + 1));
  });
  watch.observe(document.body, { childList: true, subtree: true });
  // not once focus has gone from it to something else (Chromium also blurs what is taken out of the page, to nothing)
  tries[i]!.addEventListener("blur", (e) => { if (e.relatedTarget) watch.disconnect(); }, { once: true });
}

/**
 * The overlay's `onCloseAutoFocus`. When it closes, focus goes back to the control that opened it or, when that is
 * gone (a deleted row, a page that was left), to the control that came after it, else the one before it, else the
 * page's content or the dialog it was in.
 * It takes the last press for what opened it, so it is for overlays that only a press opens.
 */
export function useFocusBack(open: boolean) {
  const back = useRef<(HTMLElement | null | undefined)[]>([]);
  useLayoutEffect(() => {
    if (!open) return;
    // a menu item goes with its menu: the button the menu hangs from stands in for it
    const menu = pressed?.closest('[role="menu"]');
    const at = menu ? document.getElementById(menu.getAttribute("aria-labelledby") ?? "") : pressed;
    const by = at?.closest<HTMLElement>(CONTROLS), around = at?.closest<HTMLElement>('main, [role="dialog"]');
    const all = [...(around?.querySelectorAll<HTMLElement>(CONTROLS) ?? [])], i = by ? all.indexOf(by) : -1;
    back.current = [by, ...(i < 0 ? [] : [...all.slice(i + 1), ...all.slice(0, i).reverse()]), around];
  }, [open]);
  return (e: Event) => {
    e.preventDefault();
    give(back.current.splice(0));
  };
}

/**
 * For a save that was refused. Its button is disabled while the request is in flight, which takes keyboard focus off it,
 * to <body>, and being enabled again does not bring it back: the rider's next Enter pressed nothing. `by` is what had
 * focus at the press. Once it is enabled it takes focus again, unless focus has gone somewhere else meanwhile, or its
 * dialog is closing (a save refused because its entry is gone).
 */
export function focusAgain(by: Element | null) {
  // focus was somewhere else at the press (Enter in a field; in WebKit a click does not focus a button), and is still there
  if (!(by instanceof HTMLButtonElement) || !by.disabled) return;
  const watch = new MutationObserver(() => {
    if (by.disabled) return;
    watch.disconnect();
    if (document.activeElement === document.body && !by.closest('[data-state="closed"]')) by.focus({ preventScroll: true });
  });
  watch.observe(by, { attributes: true, attributeFilter: ["disabled"] });
}
