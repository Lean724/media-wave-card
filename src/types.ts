import type { ActionConfig } from './action-gesture-controller';

export type { ActionConfig };

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, any>;
  last_changed?: string;
  last_updated?: string;
}

export interface HomeAssistant {
  states: Record<string, HassEntity>;
  language: string;
  locale?: {
    language: string;
  };
  themes?: {
    darkMode?: boolean;
  };
  callService: (
    domain: string,
    service: string,
    serviceData?: Record<string, any>
  ) => Promise<void>;
}

export type WaveMode = 'auto' | 'tts' | 'media';
export type MediaWaveStyle = 'sine' | 'harmonic' | 'bars' | 'pulse';
export type IdleBehavior = 'flat' | 'dim' | 'hidden';
export type FpsLimit = 30 | 60;
export type TapActionMode = 'more-info' | 'play-pause' | 'stop' | 'none';
export type PlaybackKind = 'idle' | 'tts' | 'media';

export interface MediaWaveCardConfig {
  type: string;
  entity: string;
  mode?: WaveMode;
  media_style?: MediaWaveStyle;
  idle_behavior?: IdleBehavior;
  tts_entity?: string;
  tts_keywords?: string;
  show_tts_subtitle?: boolean;
  tts_subtitle_entity?: string;
  tts_subtitle_attribute?: string;
  tts_colors?: string[];
  media_color?: string;
  volume_reactive?: boolean;
  transparent?: boolean;
  fps_limit?: FpsLimit | string;
  tap_action?: ActionConfig | TapActionMode;
  double_tap_action?: ActionConfig;
  hold_action?: ActionConfig;
}

export interface LovelaceGridOptions {
  rows?: number | 'auto';
  columns?: number | 'auto';
  min_rows?: number;
  max_rows?: number;
  min_columns?: number;
  max_columns?: number;
}
