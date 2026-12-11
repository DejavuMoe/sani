// An action keeps the original trigger's layout and semantics intact.
let dismissCurrent: (() => void) | undefined;
let nextId = 0;
let watchingTopLayer = false;
/** When a tooltip last closed: moving along a row of buttons keeps them coming at once. */
let lastHidden = 0;
/** Hover intent: a pointer passing over on its way elsewhere shows nothing. */
const HOVER_DELAY = 450;
const WARM = 300;

function watchTopLayer() {
  if (watchingTopLayer || typeof document === 'undefined') return;
  watchingTopLayer = true;
  document.addEventListener(
    'toggle',
    (e) => {
      if ((e.target as HTMLElement)?.matches?.('dialog[open], [popover="auto"]:popover-open')) dismissCurrent?.();
    },
    true,
  );
}

export function tooltip(node: HTMLElement, text: string | undefined) {
  watchTopLayer();
  const id = `sani-tooltip-${++nextId}`;
  let tip: HTMLDivElement | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const focusTarget = node.closest<HTMLElement>('button, a, [role="button"]') ?? node;
  const oldTabIndex = node.getAttribute('tabindex');
  const needsFocus = node.tabIndex < 0 && !node.closest('button, a, [role="button"]');
  if (needsFocus) node.tabIndex = 0;
  /** A press means the control is known; no tooltip until the pointer leaves. */
  let pressed = false;
  function hide() {
    clearTimeout(timer);
    if (tip) lastHidden = Date.now();
    tip?.remove(); tip = undefined;
    const ids = focusTarget.getAttribute('aria-describedby')?.split(/\s+/).filter(x => x !== id);
    if (ids?.length) focusTarget.setAttribute('aria-describedby', ids.join(' '));
    else focusTarget.removeAttribute('aria-describedby');
    if (dismissCurrent === hide) dismissCurrent = undefined;
  }
  function position() {
    if (!tip) return;
    const rect = node.getBoundingClientRect(), box = tip.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(rect.right - box.width, document.documentElement.clientWidth - box.width - 8))}px`;
    tip.style.top = `${Math.max(8, rect.bottom + box.height + 8 < innerHeight ? rect.bottom + 7 : rect.top - box.height - 7)}px`;
  }
  function show() {
    clearTimeout(timer);
    if (tip || !text) return;
    const topLayer = [...document.querySelectorAll<HTMLElement>('dialog[open], [popover="auto"]:popover-open')].at(-1);
    if (topLayer && !topLayer.contains(node)) return;
    dismissCurrent?.(); dismissCurrent = hide;
    tip = document.createElement('div');
    tip.className = 'sani-tooltip'; tip.id = id; tip.role = 'tooltip'; tip.popover = 'manual'; tip.textContent = text;
    tip.addEventListener('pointerenter', () => clearTimeout(timer));
    tip.addEventListener('pointerleave', leave);
    (node.closest('main, nav, header, [role="dialog"]') ?? document.body).append(tip); tip.showPopover();
    focusTarget.setAttribute('aria-describedby', [focusTarget.getAttribute('aria-describedby'), id].filter(Boolean).join(' '));
    position();
  }
  function enter(event: PointerEvent) {
    // A tap is not a hover; the tooltip would only flash or linger.
    if (event.pointerType === 'touch' || pressed) return;
    clearTimeout(timer);
    if (tip) return;
    if (dismissCurrent || Date.now() - lastHidden < WARM) show();
    else timer = setTimeout(show, HOVER_DELAY);
  }
  function press() { pressed = true; hide(); }
  function focus() { if (!pressed) show(); }
  function leave() { pressed = false; clearTimeout(timer); timer = setTimeout(hide, 180); }
  function escape(event: KeyboardEvent) {
    if (event.key === 'Escape' && tip) { event.preventDefault(); event.stopPropagation(); hide(); }
  }
  node.addEventListener('pointerenter', enter);
  node.addEventListener('pointerleave', leave);
  node.addEventListener('pointerdown', press);
  focusTarget.addEventListener('focusin', focus);
  focusTarget.addEventListener('focusout', hide);
  document.addEventListener('keydown', escape);
  window.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
  return {
    update(value: string | undefined) { text = value; if (tip) { tip.textContent = text ?? ''; position(); } },
    destroy() {
      hide();
      node.removeEventListener('pointerenter', enter); node.removeEventListener('pointerleave', leave); node.removeEventListener('pointerdown', press);
      focusTarget.removeEventListener('focusin', focus); focusTarget.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', escape); window.removeEventListener('scroll', hide, true); window.removeEventListener('resize', hide);
      if (needsFocus) { if (oldTabIndex === null) node.removeAttribute('tabindex'); else node.setAttribute('tabindex', oldTabIndex); }
    },
  };
}
