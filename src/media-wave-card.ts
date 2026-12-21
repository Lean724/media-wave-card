import { LitElement, html, css, TemplateResult, PropertyValues } from 'lit';
import { customElement, property, state, query } from 'lit/decorators.js';
import {
  FpsLimit,
  HomeAssistant,
  IdleBehavior,
  LovelaceGridOptions,
  MediaWaveCardConfig,
  MediaWaveStyle,
  PlaybackKind
} from './types';
import {
  ActionGestureController,
  ActionTargetConfig,
  ActionTrigger,
  fireHassAction,
  hasAction,
  hasAnyAction,
  normalizeLegacyTapAction
} from './action-gesture-controller';
import { detectPlaybackKind, getTtsSubtitle, getVolumeFactor } from './detection';
import { RenderOptions, WaveRenderer } from './wave-renderer';
import { localize } from './localize/localize';

const DEFAULT_TTS_COLORS = ['#38bdf8', '#818cf8', '#c084fc'];

@customElement('media-wave-card')
export class MediaWaveCard extends LitElement {
  @property({ attribute: false })
  public hass?: HomeAssistant;

  @state()
  private _config?: MediaWaveCardConfig;

  @state()
  private _isNarrow = false;

  @query('canvas.wave-canvas')
  private _canvasEl?: HTMLCanvasElement;

  @query('.wave-stage')
  private _stageEl?: HTMLElement;

  private _renderer?: WaveRenderer;
  private _resizeObserver?: ResizeObserver;
  private _intersectionObserver?: IntersectionObserver;
  private _rafId: number | null = null;
  private _lastTickMs = 0;
  private _lastDrawMs = 0;
  private _isIntersecting = true;
  private _isDocVisible = typeof document !== 'undefined' ? !document.hidden : true;
  private _cachedMediaColor = '#03a9f4';
  private _cachedIdleColor = '#888888';
  private _gestures = new ActionGestureController();

  public static styles = css`
    :host {
      display: block;
      height: 100%;
    }

    ha-card {
      height: 100%;
      min-height: 46px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      overflow: hidden;
      box-sizing: border-box;
      position: relative;
      transition: background-color 0.25s ease, border-color 0.25s ease;
    }

    ha-card.interactive {
      cursor: pointer;
    }

    ha-card.interactive:focus-visible {
      outline: 2px solid var(--primary-color, #03a9f4);
      outline-offset: -2px;
    }

    ha-card.transparent {
      background: transparent;
      border: none;
      box-shadow: none;
      --ha-card-background: transparent;
      --ha-card-border-width: 0px;
      --ha-card-box-shadow: none;
    }

    .wave-stage {
      position: relative;
      flex: 1 1 auto;
      width: 100%;
      min-height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }

    canvas.wave-canvas {
      display: block;
      width: 100%;
      height: 100%;
    }

    .tts-subtitle {
      flex: 0 0 auto;
      padding: 0 12px 6px;
      font-size: 0.78rem;
      line-height: 1.25;
      text-align: center;
      color: var(--primary-text-color);
      opacity: 0.88;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      pointer-events: none;
      animation: subtitleFadeIn 0.22s ease-out;
    }

    @keyframes subtitleFadeIn {
      from {
        opacity: 0;
        transform: translateY(2px);
      }
      to {
        opacity: 0.88;
        transform: translateY(0);
      }
    }

    .status-message {
      padding: 12px 16px;
      font-size: 0.85rem;
      color: var(--secondary-text-color);
      text-align: center;
    }
  `;

  public static getConfigElement(): HTMLElement {
    return document.createElement('media-wave-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): MediaWaveCardConfig {
    const firstMediaPlayer = hass
      ? Object.keys(hass.states).find((id) => id.startsWith('media_player.'))
      : undefined;

    return {
      type: 'custom:media-wave-card',
      entity: firstMediaPlayer || 'media_player.living_room',
      mode: 'auto',
      media_style: 'sine',
      idle_behavior: 'flat',
      volume_reactive: true,
      transparent: false,
      fps_limit: 60,
      tap_action: { action: 'more-info' },
      double_tap_action: { action: 'none' },
      hold_action: { action: 'none' }
    };
  }

  public setConfig(config: MediaWaveCardConfig): void {
    if (!config || typeof config !== 'object') {
      throw new Error('Invalid configuration');
    }

    const tapAction = normalizeLegacyTapAction(config.tap_action, config.entity);

    this._config = {
      mode: 'auto',
      media_style: 'sine',
      idle_behavior: 'flat',
      volume_reactive: true,
      transparent: false,
      fps_limit: 60,
      double_tap_action: { action: 'none' },
      hold_action: { action: 'none' },
      ...config,
      tap_action: tapAction
    };
  }

  public getCardSize(): number {
    return 1;
  }

  public getGridOptions(): LovelaceGridOptions {
    return {
      rows: 1,
      columns: 4,
      min_rows: 1,
      min_columns: 2
    };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    if (typeof document !== 'undefined') {
      this._isDocVisible = !document.hidden;
      document.addEventListener('visibilitychange', this._handleVisibilityChange);
    }

    if (typeof IntersectionObserver !== 'undefined') {
      this._intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          this._isIntersecting = entry ? entry.isIntersecting : true;
          this._syncAnimationState();
        },
        { threshold: 0.01 }
      );
      this._intersectionObserver.observe(this);
    }

    this.updateComplete.then(() => {
      this._setupCanvasAndObservers();
      this._refreshThemeColors();
      this._syncAnimationState();
    });
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._stopAnimationLoop();

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._handleVisibilityChange);
    }

    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = undefined;
    }

    if (this._intersectionObserver) {
      this._intersectionObserver.disconnect();
      this._intersectionObserver = undefined;
    }

    this._renderer = undefined;
    this._gestures.destroy();
  }

  protected updated(changedProps: PropertyValues): void {
    super.updated(changedProps);

    if (changedProps.has('_config') || changedProps.has('hass')) {
      this._setupCanvasAndObservers();
      this._refreshThemeColors();
      this._syncAnimationState();
    }
  }

  private _setupCanvasAndObservers(): void {
    const canvas = this._canvasEl;
    const stage = this._stageEl;
    if (!canvas || !stage) return;

    if (!this._renderer) {
      this._renderer = new WaveRenderer(canvas);
    }

    const rect = stage.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this._renderer.resize(rect.width, rect.height);
      this._isNarrow = rect.width < 140;
    }

    if (!this._resizeObserver && typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            this._isNarrow = width < 140;
            this._renderer?.resize(width, height);
            this._renderImmediate();
          }
        }
      });
      this._resizeObserver.observe(stage);
    }
  }

  private _handleVisibilityChange = (): void => {
    this._isDocVisible = typeof document !== 'undefined' ? !document.hidden : true;
    this._syncAnimationState();
  };

  private _refreshThemeColors(): void {
    if (typeof window === 'undefined' || !this.isConnected) return;
    const computed = getComputedStyle(this);
    const primary = computed.getPropertyValue('--primary-color').trim();
    const secondaryText = computed.getPropertyValue('--secondary-text-color').trim();
    const primaryText = computed.getPropertyValue('--primary-text-color').trim();

    this._cachedMediaColor = this._config?.media_color?.trim() || primary || '#03a9f4';
    this._cachedIdleColor = secondaryText || primaryText || '#888888';
  }

  private _getLanguage(): string {
    return this.hass?.locale?.language || this.hass?.language || 'en';
  }

  private _t(key: string): string {
    return localize(key, this._getLanguage());
  }

  private _getRenderOptions(): { kind: PlaybackKind; options: RenderOptions } {
    if (!this._config) {
      return {
        kind: 'idle',
        options: {
          kind: 'idle',
          mediaStyle: 'sine',
          idleBehavior: 'flat',
          ttsColors: DEFAULT_TTS_COLORS,
          mediaColor: this._cachedMediaColor,
          idleColor: this._cachedIdleColor,
          volumeFactor: 1.0
        }
      };
    }

    const kind = detectPlaybackKind(this.hass, this._config);
    const stateObj = this.hass?.states?.[this._config.entity];
    const volumeReactive = this._config.volume_reactive !== false;
    const volumeFactor = getVolumeFactor(stateObj, volumeReactive);

    const options: RenderOptions = {
      kind,
      mediaStyle: (this._config.media_style || 'sine') as MediaWaveStyle,
      idleBehavior: (this._config.idle_behavior || 'flat') as IdleBehavior,
      ttsColors:
        Array.isArray(this._config.tts_colors) && this._config.tts_colors.length > 0
          ? this._config.tts_colors
          : DEFAULT_TTS_COLORS,
      mediaColor: this._config.media_color?.trim() || this._cachedMediaColor,
      idleColor: this._cachedIdleColor,
      volumeFactor
    };

    return { kind, options };
  }

  private _getFpsLimit(): FpsLimit {
    return Number(this._config?.fps_limit) === 30 ? 30 : 60;
  }

  private _syncAnimationState(): void {
    if (!this._renderer) return;

    const { kind, options } = this._getRenderOptions();
    const canAnimate = this.isConnected && this._isDocVisible && this._isIntersecting;

    if (!canAnimate) {
      this._stopAnimationLoop();
      return;
    }

    if (this._renderer.isSettled(kind)) {
      this._stopAnimationLoop();
      this._renderer.snapToIdle(options);
      return;
    }

    if (this._rafId === null) {
      this._lastTickMs = performance.now();
      this._lastDrawMs = 0;
      this._rafId = requestAnimationFrame(this._animationStep);
    }
  }

  private _renderImmediate(): void {
    if (!this._renderer) return;
    const { options } = this._getRenderOptions();
    this._renderer.renderFrame(0, options);
  }

  private _animationStep = (nowMs: number): void => {
    this._rafId = null;

    if (!this._renderer || !this.isConnected || !this._isDocVisible || !this._isIntersecting) {
      return;
    }

    const fpsLimit = this._getFpsLimit();
    const minIntervalMs = fpsLimit === 30 ? 1000 / 30 : 0;

    if (minIntervalMs > 0 && this._lastDrawMs > 0 && nowMs - this._lastDrawMs < minIntervalMs * 0.9) {
      this._rafId = requestAnimationFrame(this._animationStep);
      return;
    }

    const dtSeconds = this._lastTickMs > 0 ? (nowMs - this._lastTickMs) / 1000 : 0.016;
    this._lastTickMs = nowMs;
    this._lastDrawMs = nowMs;

    const { kind, options } = this._getRenderOptions();
    this._renderer.renderFrame(dtSeconds, options);

    if (this._renderer.isSettled(kind)) {
      this._renderer.snapToIdle(options);
      return;
    }

    this._rafId = requestAnimationFrame(this._animationStep);
  };

  private _stopAnimationLoop(): void {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  private _getActionConfig(): ActionTargetConfig {
    if (!this._config) {
      return {
        tap_action: { action: 'none' },
        double_tap_action: { action: 'none' },
        hold_action: { action: 'none' }
      };
    }
    return {
      entity: this._config.entity,
      tap_action: normalizeLegacyTapAction(this._config.tap_action, this._config.entity),
      double_tap_action: this._config.double_tap_action ?? { action: 'none' },
      hold_action: this._config.hold_action ?? { action: 'none' }
    };
  }

  private _dispatchAction = (action: ActionTrigger): void => {
    fireHassAction(this, this._getActionConfig(), action);
  };

  private _handlePointerDown = (ev: PointerEvent): void => {
    const cfg = this._getActionConfig();
    if (!hasAnyAction(cfg)) return;
    this._gestures.handlePointerDown(ev, 'card', cfg, this._dispatchAction);
  };

  private _handlePointerMove = (ev: PointerEvent): void => {
    this._gestures.handlePointerMove(ev, 'card');
  };

  private _handlePointerUp = (ev: PointerEvent): void => {
    const cfg = this._getActionConfig();
    if (!hasAnyAction(cfg)) return;
    this._gestures.handlePointerUp(ev, 'card', cfg, this._dispatchAction);
  };

  private _handlePointerCancel = (): void => {
    this._gestures.handlePointerCancel('card');
  };

  private _handleContextMenu = (ev: Event): void => {
    this._gestures.handleContextMenu(ev, 'card', this._getActionConfig());
  };

  private _handleKeyDown(ev: KeyboardEvent): void {
    const cfg = this._getActionConfig();
    if (!hasAction(cfg.tap_action)) return;
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      this._dispatchAction('tap');
    }
  }

  protected render(): TemplateResult {
    if (!this._config?.entity) {
      return html`
        <ha-card class=${this._config?.transparent ? 'transparent' : ''}>
          <div class="status-message">${this._t('card.missing_entity')}</div>
        </ha-card>
      `;
    }

    const playerExists = !this.hass || Boolean(this.hass.states[this._config.entity]);
    if (!playerExists && !this._config.tts_entity) {
      return html`
        <ha-card class=${this._config.transparent ? 'transparent' : ''}>
          <div class="status-message">
            ${this._t('card.entity_not_found')}: ${this._config.entity}
          </div>
        </ha-card>
      `;
    }

    const kind = detectPlaybackKind(this.hass, this._config);
    const subtitle = kind === 'tts' && !this._isNarrow ? getTtsSubtitle(this.hass, this._config) : null;
    const isInteractive = hasAnyAction(this._getActionConfig());
    const stateLabel = this._t(`card.${kind}`);
    const cardClasses = [
      this._config.transparent ? 'transparent' : '',
      isInteractive ? 'interactive' : ''
    ]
      .filter(Boolean)
      .join(' ');

    return html`
      <ha-card
        class=${cardClasses}
        role=${isInteractive ? 'button' : 'img'}
        tabindex=${isInteractive ? '0' : '-1'}
        aria-label="${this._t('card.aria_label')} - ${stateLabel}"
        @pointerdown=${isInteractive ? this._handlePointerDown : undefined}
        @pointermove=${isInteractive ? this._handlePointerMove : undefined}
        @pointerup=${isInteractive ? this._handlePointerUp : undefined}
        @pointercancel=${isInteractive ? this._handlePointerCancel : undefined}
        @contextmenu=${isInteractive ? this._handleContextMenu : undefined}
        @keydown=${isInteractive ? this._handleKeyDown : undefined}
      >
        <div class="wave-stage">
          <canvas class="wave-canvas"></canvas>
        </div>
        ${subtitle ? html`<div class="tts-subtitle" title=${subtitle}>${subtitle}</div>` : ''}
      </ha-card>
    `;
  }
}
