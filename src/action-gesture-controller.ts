export type ActionTrigger = 'tap' | 'double_tap' | 'hold';

export interface ActionConfig {
  action:
    | 'none'
    | 'more-info'
    | 'toggle'
    | 'navigate'
    | 'url'
    | 'perform-action'
    | 'call-service'
    | 'assist';
  navigation_path?: string;
  navigation_replace?: boolean;
  url_path?: string;
  confirmation?: boolean | { text?: string };
  perform_action?: string;
  service?: string;
  target?: Record<string, unknown>;
  data?: Record<string, unknown>;
}

export interface ActionTargetConfig {
  entity?: string;
  tap_action?: ActionConfig;
  double_tap_action?: ActionConfig;
  hold_action?: ActionConfig;
}

const HOLD_THRESHOLD_MS = 500;
const DOUBLE_TAP_WINDOW_MS = 250;
const MOVE_THRESHOLD_PX = 10;

interface GestureState {
  pointerId?: number;
  startX: number;
  startY: number;
  held: boolean;
  moved: boolean;
  active: boolean;
  holdTimer?: number;
  tapTimer?: number;
  lastPointerType?: string;
}

export function hasAction(action?: ActionConfig): boolean {
  return Boolean(action && action.action && action.action !== 'none');
}

export function hasAnyAction(config: ActionTargetConfig): boolean {
  return (
    hasAction(config.tap_action) ||
    hasAction(config.double_tap_action) ||
    hasAction(config.hold_action)
  );
}

export function fireHassAction(
  node: HTMLElement,
  config: ActionTargetConfig,
  action: ActionTrigger
): void {
  node.dispatchEvent(
    new CustomEvent('hass-action', {
      bubbles: true,
      composed: true,
      detail: { config, action },
    })
  );
}

export function normalizeLegacyTapAction(
  tapAction: ActionConfig | string | undefined,
  entity?: string
): ActionConfig {
  if (!tapAction) {
    return { action: 'more-info' };
  }
  if (typeof tapAction === 'object' && tapAction.action) {
    return tapAction;
  }
  switch (tapAction) {
    case 'none':
      return { action: 'none' };
    case 'play-pause':
      return {
        action: 'perform-action',
        perform_action: 'media_player.media_play_pause',
        ...(entity ? { target: { entity_id: entity } } : {}),
      };
    case 'stop':
      return {
        action: 'perform-action',
        perform_action: 'media_player.media_stop',
        ...(entity ? { target: { entity_id: entity } } : {}),
      };
    case 'more-info':
    default:
      return { action: 'more-info' };
  }
}

export class ActionGestureController {
  private _states = new Map<string, GestureState>();

  private _getOrCreateState(key: string): GestureState {
    let state = this._states.get(key);
    if (!state) {
      state = { startX: 0, startY: 0, held: false, moved: false, active: false };
      this._states.set(key, state);
    }
    return state;
  }

  private _clearHoldTimer(state: GestureState): void {
    if (state.holdTimer !== undefined) {
      window.clearTimeout(state.holdTimer);
      state.holdTimer = undefined;
    }
  }

  private _clearTapTimer(state: GestureState): void {
    if (state.tapTimer !== undefined) {
      window.clearTimeout(state.tapTimer);
      state.tapTimer = undefined;
    }
  }

  public handlePointerDown(
    ev: PointerEvent,
    key: string,
    config: ActionTargetConfig,
    onAction: (action: ActionTrigger) => void
  ): void {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;

    const state = this._getOrCreateState(key);
    this._clearHoldTimer(state);

    state.pointerId = ev.pointerId;
    state.startX = ev.clientX;
    state.startY = ev.clientY;
    state.held = false;
    state.moved = false;
    state.active = true;
    state.lastPointerType = ev.pointerType;

    if (hasAction(config.hold_action)) {
      state.holdTimer = window.setTimeout(() => {
        state.holdTimer = undefined;
        if (!state.active || state.moved) return;
        state.held = true;
        onAction('hold');
      }, HOLD_THRESHOLD_MS);
    }
  }

  public handlePointerMove(ev: PointerEvent, key: string): void {
    const state = this._states.get(key);
    if (!state || !state.active || state.moved) return;
    if (state.pointerId !== undefined && ev.pointerId !== state.pointerId) return;

    if (Math.hypot(ev.clientX - state.startX, ev.clientY - state.startY) > MOVE_THRESHOLD_PX) {
      state.moved = true;
      this._clearHoldTimer(state);
    }
  }

  public handlePointerUp(
    ev: PointerEvent,
    key: string,
    config: ActionTargetConfig,
    onAction: (action: ActionTrigger) => void
  ): void {
    const state = this._states.get(key);
    if (!state || !state.active) return;
    if (state.pointerId !== undefined && ev.pointerId !== state.pointerId) return;

    this._clearHoldTimer(state);
    state.active = false;

    if (state.held || state.moved) {
      this._clearTapTimer(state);
      state.moved = false;
      return;
    }

    if (hasAction(config.double_tap_action)) {
      if (state.tapTimer !== undefined) {
        this._clearTapTimer(state);
        onAction('double_tap');
      } else {
        state.tapTimer = window.setTimeout(() => {
          state.tapTimer = undefined;
          if (hasAction(config.tap_action)) onAction('tap');
        }, DOUBLE_TAP_WINDOW_MS);
      }
      return;
    }

    this._clearTapTimer(state);
    if (hasAction(config.tap_action)) onAction('tap');
  }

  public handlePointerCancel(key: string): void {
    const state = this._states.get(key);
    if (!state) return;
    this._clearHoldTimer(state);
    this._clearTapTimer(state);
    state.active = false;
    state.held = false;
    state.moved = false;
  }

  public handleContextMenu(ev: Event, key: string, config: ActionTargetConfig): void {
    if (!hasAction(config.hold_action)) return;
    const state = this._states.get(key);
    if (state?.held || state?.lastPointerType === 'touch' || state?.lastPointerType === 'pen') {
      ev.preventDefault();
    }
  }

  public destroy(): void {
    for (const state of this._states.values()) {
      this._clearHoldTimer(state);
      this._clearTapTimer(state);
    }
    this._states.clear();
  }
}
