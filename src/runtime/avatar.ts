export interface AvatarSideRuntimeConfig {
  enabled: boolean;
  dataUrl: string;
  size: number;
  gap: number;
  borderRadius: number;
  background: string;
  borderColor: string;
}

export interface ExtrasRuntimeState {
  avatar: AvatarSideRuntimeConfig;
  userAvatar: AvatarSideRuntimeConfig;
  notice: {
    enabled: boolean;
    fallbackBody: string;
  };
  configPath: string;
}

interface ExtrasBridge {
  getState: () => Promise<ExtrasRuntimeState>;
  saveState: (patch: Partial<ExtrasRuntimeState>) => Promise<ExtrasRuntimeState>;
  pickImage: (target: 'avatar' | 'userAvatar') => Promise<ExtrasRuntimeState>;
  clearImage: (target: 'avatar' | 'userAvatar') => Promise<ExtrasRuntimeState>;
}

declare global {
  interface Window {
    antigravityExtras?: ExtrasBridge;
  }
}

const STYLE_ID = 'agy-extras-avatar-style';
const PANEL_STYLE_ID = 'agy-extras-panel-style';
const PANEL_ID = 'agy-extras-appearance-card';
const REPLY_SELECTOR = '[data-testid="agent-response"]';
const USER_MSG_SELECTOR = '[data-testid="user-message"]';
const USER_FRAME_CLASS = 'agy-user-bubble-frame';
const APPEARANCE_ANCHOR = '#appearance-seasonal-touches, [data-testid="seasonal-touches-setting-row"]';

function safeCssUrl(dataUrl: string): string {
  return dataUrl.replace(/"/g, '%22').replace(/\n/g, '');
}

function buildAvatarCss(state: ExtrasRuntimeState): string {
  const chunks: string[] = [];

  if (state.avatar.enabled && state.avatar.dataUrl) {
    const { size, gap, borderRadius, background, borderColor, dataUrl } = state.avatar;
    const stride = size + gap;
    const targets = `:is(
      ${REPLY_SELECTOR} [data-testid="planner-response-text"]:not([data-testid="worked-for-collapsible"] *),
      ${REPLY_SELECTOR} > [data-step-list] > div[data-step-index].px-2.py-1,
      ${REPLY_SELECTOR}:has(> [data-step-rows]):has(> h6)
    )`;

    chunks.push(`
      ${targets} {
        position: relative;
        box-sizing: border-box;
        --ae-ai-size: ${size}px;
        min-height: calc(var(--ae-ai-size) + 2px);
      }
      ${targets}:not([data-ae-gutter], [data-ae-gutter] *) {
        padding-inline-start: ${stride}px;
      }
      ${targets}::before {
        content: "";
        position: absolute;
        inset-inline-start: var(--ae-ai-offset, 0px);
        top: 2px;
        width: var(--ae-ai-size);
        height: var(--ae-ai-size);
        border-radius: ${borderRadius}px;
        background: ${background} url("${safeCssUrl(dataUrl)}") center / contain no-repeat;
        box-shadow: inset 0 0 0 1px ${borderColor};
        pointer-events: none;
      }
      ${REPLY_SELECTOR}[data-ae-gutter] {
        --ae-ai-offset: -${stride}px;
      }
      ${REPLY_SELECTOR}[data-ae-gutter] ${targets}.px-2 {
        --ae-ai-offset: calc(0.5rem - ${stride}px);
      }
    `);
  }

  if (state.userAvatar.enabled && state.userAvatar.dataUrl) {
    const { size, gap, borderRadius, background, borderColor, dataUrl } = state.userAvatar;
    const stride = size + gap;
    const frameSel = `${USER_MSG_SELECTOR} > .${USER_FRAME_CLASS}`;

    chunks.push(`
      ${frameSel} {
        position: relative;
        overflow: visible;
        --ae-user-size: ${size}px;
        min-height: var(--ae-user-size);
      }
      ${USER_MSG_SELECTOR}:not([data-ae-user-gutter]) > .${USER_FRAME_CLASS} {
        margin-inline-end: ${stride}px;
      }
      ${frameSel}::after {
        content: "";
        position: absolute;
        inset-inline-end: -${stride}px;
        top: 2px;
        width: var(--ae-user-size);
        height: var(--ae-user-size);
        border-radius: ${borderRadius}px;
        background: ${background} url("${safeCssUrl(dataUrl)}") center / cover no-repeat;
        box-shadow: inset 0 0 0 1px ${borderColor};
        pointer-events: none;
      }
    `);
  }

  return chunks.join('\n');
}

function ensurePanelStyles(): void {
  if (document.getElementById(PANEL_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = PANEL_STYLE_ID;
  style.textContent = `
    #${PANEL_ID} {
      margin-top: 16px;
      padding: 16px;
      border-radius: 12px;
      border: 1px solid var(--border, rgb(128 128 128 / 22%));
      background: var(--card, transparent);
      color: var(--foreground, inherit);
      font-size: 13px;
      line-height: 1.45;
      box-sizing: border-box;
      width: 100%;
    }
    #${PANEL_ID}.ae-flat {
      margin-top: 8px;
      padding: 16px 0 0;
      border: 0;
      border-top: 1px solid var(--border, rgb(128 128 128 / 20%));
      border-radius: 0;
      background: transparent;
    }
    #${PANEL_ID} .ae-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
    }
    #${PANEL_ID} .ae-title {
      font-size: 13px;
      font-weight: 600;
      letter-spacing: -0.01em;
    }
    #${PANEL_ID} .ae-sub {
      font-size: 11px;
      color: var(--muted-foreground, rgb(128 128 128 / 80%));
    }
    #${PANEL_ID} .ae-section {
      padding: 12px 0;
      border-top: 1px solid var(--border, rgb(128 128 128 / 16%));
    }
    #${PANEL_ID} .ae-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    #${PANEL_ID} .ae-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    #${PANEL_ID} .ae-preview {
      width: 36px;
      height: 36px;
      flex: 0 0 36px;
      background-position: center;
      background-repeat: no-repeat;
      background-size: contain;
      border: 1px solid var(--border, rgb(128 128 128 / 26%));
      box-sizing: border-box;
    }
    #${PANEL_ID} .ae-preview.is-user {
      background-size: cover;
    }
    #${PANEL_ID} .ae-label {
      font-size: 13px;
      font-weight: 500;
    }
    #${PANEL_ID} .ae-hint {
      font-size: 11px;
      color: var(--muted-foreground, rgb(128 128 128 / 80%));
    }
    #${PANEL_ID} .ae-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    #${PANEL_ID} button.ae-btn {
      appearance: none;
      height: 26px;
      padding: 0 10px;
      border-radius: 6px;
      border: 1px solid var(--border, rgb(128 128 128 / 28%));
      background: transparent;
      color: var(--foreground, inherit);
      font-size: 12px;
      cursor: pointer;
    }
    #${PANEL_ID} button.ae-btn:hover {
      background: rgb(128 128 128 / 12%);
    }
    #${PANEL_ID} button.ae-btn.ae-primary {
      background: var(--primary, #3d6cd4);
      border-color: transparent;
      color: var(--primary-foreground, #fff);
    }
    #${PANEL_ID} .ae-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin-top: 10px;
    }
    #${PANEL_ID} .ae-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 11px;
      color: var(--muted-foreground, rgb(128 128 128 / 85%));
    }
    #${PANEL_ID} .ae-field input[type="range"] {
      width: 100%;
      accent-color: var(--primary, #3d6cd4);
    }
    #${PANEL_ID} .ae-field input[type="text"] {
      height: 26px;
      padding: 0 8px;
      border-radius: 6px;
      border: 1px solid var(--border, rgb(128 128 128 / 28%));
      background: transparent;
      color: var(--foreground, inherit);
      font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    #${PANEL_ID} .ae-val {
      font-variant-numeric: tabular-nums;
      color: var(--foreground, inherit);
      margin-left: 4px;
    }
    #${PANEL_ID} input[type="checkbox"].ae-toggle {
      width: 15px;
      height: 15px;
      accent-color: var(--primary, #3d6cd4);
      cursor: pointer;
    }
    #${PANEL_ID} .ae-status {
      margin-top: 8px;
      font-size: 11px;
      color: var(--muted-foreground, rgb(128 128 128 / 80%));
      min-height: 16px;
    }
    #${PANEL_ID} .ae-notice-meta {
      margin-top: 10px;
      font-size: 11px;
      color: var(--muted-foreground, rgb(128 128 128 / 80%));
    }
    #${PANEL_ID} .ae-notice-input {
      width: 100%;
      margin-top: 4px;
      height: 28px;
      padding: 0 8px;
      border-radius: 6px;
      border: 1px solid var(--border, rgb(128 128 128 / 28%));
      background: transparent;
      color: var(--foreground, inherit);
      font-size: 12px;
      box-sizing: border-box;
    }
    @media (max-width: 640px) {
      #${PANEL_ID} .ae-grid {
        grid-template-columns: 1fr;
      }
      #${PANEL_ID} .ae-row {
        flex-direction: column;
        align-items: flex-start;
      }
    }
  `;
  document.head.appendChild(style);
}

export function mountExtras(initialState: ExtrasRuntimeState, injectedBridge?: ExtrasBridge | null): void {
  if (window.top !== window || !['127.0.0.1', 'localhost'].includes(location.hostname)) {
    return;
  }

  const bridge: ExtrasBridge | null = injectedBridge ?? window.antigravityExtras ?? null;
  let currentState: ExtrasRuntimeState = initialState;
  let statusMessage = '';
  let saveTimer: number | undefined;

  function applyStyles(): void {
    let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      document.head.appendChild(style);
    }
    style.textContent = buildAvatarCss(currentState);
  }

  function setStatus(text: string): void {
    statusMessage = text;
    const el = document.querySelector(`#${PANEL_ID} .ae-status`);
    if (el) el.textContent = text;
  }

  async function commit(patch: Partial<ExtrasRuntimeState>): Promise<void> {
    if (!bridge) {
      setStatus('Live saving unavailable in preview mode.');
      return;
    }
    try {
      currentState = await bridge.saveState(patch);
      applyStyles();
      syncAllGutters();
      setStatus('Saved live to config.json');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    }
  }

  function scheduleSave(patch: Partial<ExtrasRuntimeState>): void {
    if (saveTimer !== undefined) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      void commit(patch);
    }, 180);
  }

  function renderAvatarSection(
    parent: HTMLElement,
    target: 'avatar' | 'userAvatar',
    title: string,
    hint: string,
    isUser: boolean,
  ): void {
    const cfg = currentState[target];
    const section = document.createElement('div');
    section.className = 'ae-section';

    const top = document.createElement('div');
    top.className = 'ae-row';

    const left = document.createElement('div');
    left.className = 'ae-left';

    const preview = document.createElement('div');
    preview.className = isUser ? 'ae-preview is-user' : 'ae-preview';
    preview.style.borderRadius = `${Math.min(cfg.borderRadius, 18)}px`;
    preview.style.backgroundColor = cfg.background;
    if (cfg.dataUrl) {
      preview.style.backgroundImage = `url("${safeCssUrl(cfg.dataUrl)}")`;
    }

    const meta = document.createElement('div');
    const label = document.createElement('div');
    label.className = 'ae-label';
    label.textContent = title;
    const desc = document.createElement('div');
    desc.className = 'ae-hint';
    desc.textContent = cfg.dataUrl ? hint : `${hint} · no image selected`;
    meta.append(label, desc);
    left.append(preview, meta);

    const actions = document.createElement('div');
    actions.className = 'ae-actions';

    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.className = 'ae-toggle';
    toggle.checked = cfg.enabled;
    toggle.title = 'Toggle avatar';
    toggle.addEventListener('change', () => {
      currentState[target].enabled = toggle.checked;
      applyStyles();
      syncAllGutters();
      void commit({ [target]: { ...currentState[target], enabled: toggle.checked } });
    });

    const pickBtn = document.createElement('button');
    pickBtn.type = 'button';
    pickBtn.className = 'ae-btn ae-primary';
    pickBtn.textContent = cfg.dataUrl ? 'Change image' : 'Choose image';
    pickBtn.addEventListener('click', async () => {
      if (!bridge) {
        setStatus('Live saving unavailable in preview mode.');
        return;
      }
      try {
        currentState = await bridge.pickImage(target);
        applyStyles();
        syncAllGutters();
        refreshPanel();
        setStatus('Updated image live');
      } catch (err) {
        setStatus(err instanceof Error ? err.message : String(err));
      }
    });

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'ae-btn';
    clearBtn.textContent = 'Clear';
    clearBtn.disabled = !cfg.dataUrl;
    clearBtn.addEventListener('click', async () => {
      if (!bridge) return;
      currentState = await bridge.clearImage(target);
      applyStyles();
      syncAllGutters();
      refreshPanel();
      setStatus('Cleared image');
    });

    actions.append(toggle, pickBtn, clearBtn);
    top.append(left, actions);

    const grid = document.createElement('div');
    grid.className = 'ae-grid';

    const makeRange = (
      labelText: string,
      value: number,
      min: number,
      max: number,
      format: (v: number) => string,
      onInput: (v: number) => void,
    ) => {
      const wrap = document.createElement('label');
      wrap.className = 'ae-field';
      const head = document.createElement('span');
      const nameSpan = document.createElement('span');
      nameSpan.textContent = labelText;
      const valSpan = document.createElement('span');
      valSpan.className = 'ae-val';
      valSpan.textContent = format(value);
      head.append(nameSpan, valSpan);
      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.value = String(Math.min(max, Math.max(min, value)));
      input.addEventListener('input', () => {
        const next = Number(input.value);
        valSpan.textContent = format(next);
        onInput(next);
      });
      wrap.append(head, input);
      return wrap;
    };

    const sizeControl = makeRange('Size', cfg.size, 20, 64, v => `${v}px`, next => {
      currentState[target].size = next;
      applyStyles();
      syncAllGutters();
      scheduleSave({ [target]: { ...currentState[target], size: next } });
    });

    const radiusControl = makeRange(
      'Radius',
      Math.min(cfg.borderRadius, 32),
      0,
      32,
      v => (v >= 32 ? 'Round' : `${v}px`),
      next => {
        const stored = next >= 32 ? 999 : next;
        currentState[target].borderRadius = stored;
        preview.style.borderRadius = `${Math.min(stored, 18)}px`;
        applyStyles();
        scheduleSave({ [target]: { ...currentState[target], borderRadius: stored } });
      },
    );

    const bgWrap = document.createElement('label');
    bgWrap.className = 'ae-field';
    const bgHead = document.createElement('span');
    bgHead.textContent = 'Background';
    const bgInput = document.createElement('input');
    bgInput.type = 'text';
    bgInput.value = cfg.background;
    bgInput.placeholder = 'transparent';
    bgInput.addEventListener('change', () => {
      const next = bgInput.value.trim() || 'transparent';
      currentState[target].background = next;
      preview.style.backgroundColor = next;
      applyStyles();
      void commit({ [target]: { ...currentState[target], background: next } });
    });
    bgWrap.append(bgHead, bgInput);

    grid.append(sizeControl, radiusControl, bgWrap);
    section.append(top, grid);
    parent.appendChild(section);
  }

  function findAppearanceCardContainer(anchor: HTMLElement): HTMLElement | null {
    let cur: HTMLElement | null = anchor.parentElement;
    let depth = 0;
    while (cur && depth < 6) {
      const style = getComputedStyle(cur);
      const hasBorder =
        Number.parseFloat(style.borderTopWidth) > 0 &&
        Number.parseFloat(style.borderBottomWidth) > 0 &&
        Number.parseFloat(style.borderLeftWidth) > 0 &&
        Number.parseFloat(style.borderRightWidth) > 0;
      const radius = Number.parseFloat(style.borderTopLeftRadius);
      if (hasBorder && radius >= 6) {
        return cur;
      }
      if (cur.matches('[data-testid="settings-main-scroller"]')) break;
      cur = cur.parentElement;
      depth++;
    }
    return null;
  }

  function buildPanel(flat = false): HTMLElement {
    ensurePanelStyles();
    const card = document.createElement('section');
    card.id = PANEL_ID;
    if (flat) card.classList.add('ae-flat');

    const head = document.createElement('div');
    head.className = 'ae-head';
    const title = document.createElement('div');
    title.className = 'ae-title';
    title.textContent = 'Antigravity Extras';
    const sub = document.createElement('div');
    sub.className = 'ae-sub';
    sub.textContent = 'Avatars & notifications · live saved';
    head.append(title, sub);
    card.appendChild(head);

    renderAvatarSection(card, 'avatar', 'Assistant Avatar', 'Shown on the left of replies', false);
    renderAvatarSection(card, 'userAvatar', 'Your Avatar', 'Shown on the right of your messages', true);

    const noticeSec = document.createElement('div');
    noticeSec.className = 'ae-section';
    const noticeRow = document.createElement('div');
    noticeRow.className = 'ae-row';
    const noticeLeft = document.createElement('div');
    const noticeLabel = document.createElement('div');
    noticeLabel.className = 'ae-label';
    noticeLabel.textContent = 'Reply Notifications';
    const noticeHint = document.createElement('div');
    noticeHint.className = 'ae-hint';
    noticeHint.textContent = 'Show the final reply excerpt when a turn completes';
    noticeLeft.append(noticeLabel, noticeHint);

    const noticeToggle = document.createElement('input');
    noticeToggle.type = 'checkbox';
    noticeToggle.className = 'ae-toggle';
    noticeToggle.checked = currentState.notice.enabled;
    noticeToggle.addEventListener('change', () => {
      currentState.notice.enabled = noticeToggle.checked;
      void commit({ notice: { ...currentState.notice } });
    });
    noticeRow.append(noticeLeft, noticeToggle);

    const fallbackMeta = document.createElement('div');
    fallbackMeta.className = 'ae-notice-meta';
    fallbackMeta.textContent = 'Fallback text (used only when a reply cannot be read)';

    const fallbackInput = document.createElement('input');
    fallbackInput.type = 'text';
    fallbackInput.className = 'ae-notice-input';
    fallbackInput.value = currentState.notice.fallbackBody;
    fallbackInput.placeholder = 'Task finished. Click to view the reply.';
    fallbackInput.addEventListener('change', () => {
      currentState.notice.fallbackBody = fallbackInput.value.trim() || 'Task finished. Click to view the reply.';
      void commit({ notice: { ...currentState.notice } });
    });
    noticeSec.append(noticeRow, fallbackMeta, fallbackInput);
    card.appendChild(noticeSec);

    const status = document.createElement('div');
    status.className = 'ae-status';
    status.textContent = statusMessage;
    card.appendChild(status);

    return card;
  }

  function refreshPanel(): void {
    const existing = document.getElementById(PANEL_ID);
    if (!existing) return;
    existing.replaceWith(buildPanel(existing.classList.contains('ae-flat')));
  }

  function mountPanelIfOnAppearance(): void {
    if (document.getElementById(PANEL_ID)) return;
    const anchor = document.querySelector<HTMLElement>(APPEARANCE_ANCHOR);
    if (!anchor || !anchor.parentElement) return;
    const outerCard = findAppearanceCardContainer(anchor);
    if (outerCard && outerCard.parentElement) {
      outerCard.insertAdjacentElement('afterend', buildPanel(false));
    } else {
      anchor.insertAdjacentElement('afterend', buildPanel(true));
    }
  }

  const aiTracked = new Map<HTMLElement, HTMLElement[]>();
  const userTracked = new Map<HTMLElement, HTMLElement[]>();
  let resizeObserver: ResizeObserver | null = null;

  function updateGutters(): void {
    const aiStride = currentState.avatar.size + currentState.avatar.gap;
    const aiUpdates: Array<[HTMLElement, boolean]> = [];
    for (const [row, clipEdges] of aiTracked) {
      const leftBound = Math.max(0, ...clipEdges.map(el => el.getBoundingClientRect().left + el.clientLeft));
      aiUpdates.push([row, row.getBoundingClientRect().left - leftBound >= aiStride + 4]);
    }
    for (const [row, fits] of aiUpdates) {
      row.toggleAttribute('data-ae-gutter', fits);
    }

    const userStride = currentState.userAvatar.size + currentState.userAvatar.gap;
    const userUpdates: Array<[HTMLElement, boolean]> = [];
    for (const [row, clipEdges] of userTracked) {
      const frame = row.querySelector<HTMLElement>(`.${USER_FRAME_CLASS}`);
      if (!frame) continue;
      const rightBound = Math.min(
        window.innerWidth,
        ...clipEdges.map(el => el.getBoundingClientRect().right),
      );
      userUpdates.push([row, rightBound - frame.getBoundingClientRect().right >= userStride + 4]);
    }
    for (const [row, fits] of userUpdates) {
      row.toggleAttribute('data-ae-user-gutter', fits);
    }
  }

  function collectClipEdges(el: HTMLElement): HTMLElement[] {
    const edges: HTMLElement[] = [];
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      if (getComputedStyle(parent).overflowX === 'visible') continue;
      edges.push(parent);
      resizeObserver?.observe(parent);
    }
    return edges;
  }

  function syncAllGutters(): void {
    if (!resizeObserver) return;
    resizeObserver.disconnect();
    aiTracked.clear();
    userTracked.clear();

    for (const row of document.querySelectorAll<HTMLElement>(REPLY_SELECTOR)) {
      const edges = collectClipEdges(row);
      resizeObserver.observe(row);
      aiTracked.set(row, edges);
    }
    for (const row of document.querySelectorAll<HTMLElement>(USER_MSG_SELECTOR)) {
      const edges = collectClipEdges(row);
      resizeObserver.observe(row);
      userTracked.set(row, edges);
    }
    updateGutters();
  }

  function install(): void {
    resizeObserver = new ResizeObserver(updateGutters);
    applyStyles();
    syncAllGutters();
    mountPanelIfOnAppearance();

    const matchesInteresting = (node: Node): boolean => {
      if (node.nodeType !== Node.ELEMENT_NODE) return false;
      const el = node as Element;
      return (
        el.matches(REPLY_SELECTOR) ||
        el.matches(USER_MSG_SELECTOR) ||
        el.matches(APPEARANCE_ANCHOR) ||
        Boolean(el.querySelector(`${REPLY_SELECTOR}, ${USER_MSG_SELECTOR}, ${APPEARANCE_ANCHOR}`))
      );
    };

    new MutationObserver(changes => {
      let touchedMessages = false;
      for (const change of changes) {
        if ([...change.addedNodes, ...change.removedNodes].some(matchesInteresting)) {
          touchedMessages = true;
          break;
        }
      }
      if (touchedMessages) {
        syncAllGutters();
        mountPanelIfOnAppearance();
      }
    }).observe(document.body, { childList: true, subtree: true });

    if (bridge) {
      void bridge.getState().then(liveState => {
        if (!liveState) return;
        currentState = liveState;
        applyStyles();
        syncAllGutters();
        refreshPanel();
      }).catch(() => {
        // Keep initial baked state if IPC is not ready.
      });
    }
  }

  if (document.body) install();
  else document.addEventListener('DOMContentLoaded', install, { once: true });
}
