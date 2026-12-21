import { LitElement, html, css, TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { HomeAssistant, MediaWaveCardConfig } from './types';
import { localize } from './localize/localize';
import { normalizeLegacyTapAction } from './action-gesture-controller';

@customElement('media-wave-card-editor')
export class MediaWaveCardEditor extends LitElement {
  @property({ attribute: false })
  public hass!: HomeAssistant;

  @state()
  private _config!: MediaWaveCardConfig;

  public static styles = css`
    ha-form {
      display: block;
      margin-bottom: 16px;
    }
  `;

  public setConfig(config: MediaWaveCardConfig): void {
    this._config = { ...config };
  }

  private _getLanguage(): string {
    return this.hass?.locale?.language || this.hass?.language || 'en';
  }

  private _t(key: string): string {
    return localize(key, this._getLanguage());
  }

  private _computeLabel = (schema: any): string => schema.label || schema.name;

  private _getFormData(): Record<string, any> {
    if (!this._config) return {};
    return {
      mode: 'auto',
      media_style: 'sine',
      idle_behavior: 'flat',
      volume_reactive: true,
      transparent: false,
      show_tts_subtitle: Boolean(this._config.tts_subtitle_entity),
      ...this._config,
      tap_action: normalizeLegacyTapAction(this._config.tap_action, this._config.entity),
      double_tap_action: this._config.double_tap_action ?? { action: 'none' },
      hold_action: this._config.hold_action ?? { action: 'none' },
      fps_limit: String(Number(this._config.fps_limit) === 30 ? 30 : 60)
    };
  }

  private _getSchema(): any[] {
    const schema: any[] = [
      {
        name: 'entity',
        label: this._t('editor.entity'),
        selector: {
          entity: {
            domain: 'media_player'
          }
        }
      },
      {
        name: 'mode',
        label: this._t('editor.mode'),
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'auto', label: this._t('editor.options.mode.auto') },
              { value: 'tts', label: this._t('editor.options.mode.tts') },
              { value: 'media', label: this._t('editor.options.mode.media') }
            ]
          }
        }
      },
      {
        name: 'media_style',
        label: this._t('editor.media_style'),
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'sine', label: this._t('editor.options.media_style.sine') },
              { value: 'harmonic', label: this._t('editor.options.media_style.harmonic') },
              { value: 'bars', label: this._t('editor.options.media_style.bars') },
              { value: 'pulse', label: this._t('editor.options.media_style.pulse') }
            ]
          }
        }
      },
      {
        name: 'idle_behavior',
        label: this._t('editor.idle_behavior'),
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'flat', label: this._t('editor.options.idle_behavior.flat') },
              { value: 'dim', label: this._t('editor.options.idle_behavior.dim') },
              { value: 'hidden', label: this._t('editor.options.idle_behavior.hidden') }
            ]
          }
        }
      },
      {
        name: 'tts_entity',
        label: this._t('editor.tts_entity'),
        selector: {
          entity: {
            domain: ['assist_satellite', 'input_boolean', 'binary_sensor']
          }
        }
      },
      {
        name: 'tts_keywords',
        label: this._t('editor.tts_keywords'),
        selector: { text: {} }
      },
      {
        name: 'show_tts_subtitle',
        label: this._t('editor.show_tts_subtitle'),
        selector: { boolean: {} }
      },
      {
        name: 'tts_subtitle_entity',
        label: this._t('editor.tts_subtitle_entity'),
        selector: {
          entity: {
            domain: ['input_text', 'sensor']
          }
        }
      }
    ];

    if (this._config?.tts_subtitle_entity) {
      schema.push({
        name: 'tts_subtitle_attribute',
        label: this._t('editor.tts_subtitle_attribute'),
        selector: {
          attribute: {
            entity_id: this._config.tts_subtitle_entity
          }
        }
      });
    }

    schema.push(
      {
        name: 'media_color',
        label: this._t('editor.media_color'),
        selector: { text: {} }
      },
      {
        name: 'volume_reactive',
        label: this._t('editor.volume_reactive'),
        selector: { boolean: {} }
      },
      {
        name: 'transparent',
        label: this._t('editor.transparent'),
        selector: { boolean: {} }
      },
      {
        name: 'fps_limit',
        label: this._t('editor.fps_limit'),
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: '60', label: this._t('editor.options.fps_limit.60') },
              { value: '30', label: this._t('editor.options.fps_limit.30') }
            ]
          }
        }
      },
      {
        name: 'tap_action',
        label: this._t('editor.tap_action'),
        selector: {
          ui_action: {
            default_action: 'more-info'
          }
        }
      },
      {
        name: 'double_tap_action',
        label: this._t('editor.double_tap_action'),
        selector: {
          ui_action: {
            default_action: 'none'
          }
        }
      },
      {
        name: 'hold_action',
        label: this._t('editor.hold_action'),
        selector: {
          ui_action: {
            default_action: 'none'
          }
        }
      }
    );

    return schema;
  }

  private _valueChanged(ev: CustomEvent): void {
    ev.stopPropagation();
    if (!this._config || !this.hass) return;

    const target = ev.target as any;
    if (!target || target.tagName !== 'HA-FORM' || !ev.detail?.value) {
      return;
    }

    const rawValue = { ...ev.detail.value };
    const nextConfig: MediaWaveCardConfig = {
      type: this._config.type,
      ...rawValue
    };

    if (this._config.tts_colors && !nextConfig.tts_colors) {
      nextConfig.tts_colors = this._config.tts_colors;
    }

    if (nextConfig.fps_limit !== undefined) {
      nextConfig.fps_limit = Number(nextConfig.fps_limit) === 30 ? 30 : 60;
    }

    const optionalKeys: (keyof MediaWaveCardConfig)[] = [
      'tts_entity',
      'tts_keywords',
      'tts_subtitle_entity',
      'tts_subtitle_attribute',
      'media_color'
    ];

    for (const key of optionalKeys) {
      if (nextConfig[key] === '' || nextConfig[key] === undefined || nextConfig[key] === null) {
        delete nextConfig[key];
      }
    }

    if (!nextConfig.tts_subtitle_entity) {
      delete nextConfig.tts_subtitle_attribute;
    }

    this._config = nextConfig;

    this.dispatchEvent(
      new CustomEvent('config-changed', {
        bubbles: true,
        composed: true,
        detail: { config: this._config }
      })
    );
  }

  protected render(): TemplateResult {
    if (!this.hass || !this._config) {
      return html``;
    }

    return html`
      <ha-form
        .hass=${this.hass}
        .data=${this._getFormData()}
        .schema=${this._getSchema()}
        .computeLabel=${this._computeLabel}
        @value-changed=${this._valueChanged}
      ></ha-form>
    `;
  }
}
