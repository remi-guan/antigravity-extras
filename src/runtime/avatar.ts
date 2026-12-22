export interface AvatarRuntimeConfig {
  dataUrl: string;
  size: number;
  gap: number;
  borderRadius: number;
  background: string;
  borderColor: string;
}

const STYLE_ID = 'abm-avatar-style';
const REPLY_SELECTOR = '[data-testid="agent-response"]';

export function mountAvatar(config: AvatarRuntimeConfig): void {
  if (window.top !== window || !['127.0.0.1', 'localhost'].includes(location.hostname)) {
    return;
  }

  function install(): void {
    if (document.getElementById(STYLE_ID)) return;

    const style = document.createElement('style');
    style.id = STYLE_ID;

    // A tool run renders its final Markdown as a direct step-list child.
    // Collapsible tool logs and nested rows stay clean without an avatar.
    const targets = `:is(
      ${REPLY_SELECTOR} [data-testid="planner-response-text"]:not([data-testid="worked-for-collapsible"] *),
      ${REPLY_SELECTOR} > [data-step-list] > div[data-step-index].px-2.py-1,
      ${REPLY_SELECTOR}:has(> [data-step-rows]):has(> h6)
    )`;

    const { size, gap, borderRadius, background, borderColor, dataUrl } = config;
    const stride = size + gap;

    style.textContent = `
      ${targets} {
        position: relative;
        box-sizing: border-box;
        --ab-avatar-size: ${size}px;
        min-height: calc(var(--ab-avatar-size) + 2px);
      }
      /* Leave the native text column untouched unless horizontal space runs out. */
      ${targets}:not([data-ab-gutter], [data-ab-gutter] *) {
        padding-inline-start: ${stride}px;
      }
      ${targets}::before {
        content: "";
        position: absolute;
        inset-inline-start: var(--ab-avatar-offset, 0px);
        top: 2px;
        width: var(--ab-avatar-size);
        height: var(--ab-avatar-size);
        border-radius: ${borderRadius}px;
        background: ${background} url("${dataUrl}") center / contain no-repeat;
        box-shadow: inset 0 0 0 1px ${borderColor};
        pointer-events: none;
      }
      ${REPLY_SELECTOR}[data-ab-gutter] {
        --ab-avatar-offset: -${stride}px;
      }
      ${REPLY_SELECTOR}[data-ab-gutter] ${targets}.px-2 {
        --ab-avatar-offset: calc(0.5rem - ${stride}px);
      }
    `;
    document.head.appendChild(style);

    const tracked = new Map<HTMLElement, HTMLElement[]>();
    const resizeObserver = new ResizeObserver(updateGutters);

    function updateGutters(): void {
      const updates: Array<[HTMLElement, boolean]> = [];
      for (const [row, clipEdges] of tracked) {
        const leftBound = Math.max(
          0,
          ...clipEdges.map(el => el.getBoundingClientRect().left + el.clientLeft),
        );
        updates.push([row, row.getBoundingClientRect().left - leftBound >= stride + 4]);
      }
      for (const [row, fits] of updates) {
        row.toggleAttribute('data-ab-gutter', fits);
      }
    }

    function syncTrackedRows(): void {
      resizeObserver.disconnect();
      tracked.clear();
      const rows = document.querySelectorAll<HTMLElement>(REPLY_SELECTOR);
      for (const row of rows) {
        const clipEdges: HTMLElement[] = [];
        for (let el = row.parentElement; el; el = el.parentElement) {
          if (getComputedStyle(el).overflowX === 'visible') continue;
          clipEdges.push(el);
          resizeObserver.observe(el);
        }
        resizeObserver.observe(row);
        tracked.set(row, clipEdges);
      }
      updateGutters();
    }

    const isReplyNode = (node: Node): boolean =>
      node.nodeType === Node.ELEMENT_NODE &&
      ((node as Element).matches(REPLY_SELECTOR) || Boolean((node as Element).querySelector(REPLY_SELECTOR)));

    const mutationObserver = new MutationObserver(changes => {
      if (changes.some(change => [...change.addedNodes, ...change.removedNodes].some(isReplyNode))) {
        syncTrackedRows();
      }
    });
    mutationObserver.observe(document.body, { childList: true, subtree: true });
    syncTrackedRows();
  }

  if (document.body) install();
  else document.addEventListener('DOMContentLoaded', install, { once: true });
}
