import { HassEntity, HomeAssistant, MediaWaveCardConfig, PlaybackKind } from './types';

export const BUILTIN_TTS_MARKERS = [
  '/api/tts_proxy/',
  'tts_proxy',
  'media-source://tts',
  'tts.',
  'piper',
  'google_translate',
  'cloud_say',
  'announcement'
];

const INVALID_TEXT_VALUES = new Set(['unknown', 'unavailable', 'none', 'null', '']);
const AUDIO_EXT_REGEX = /\.(mp3|wav|ogg|flac|m4a|aac)(\?.*)?$/i;
const URL_LIKE_REGEX = /^(https?:\/\/|media-source:\/\/|\/api\/|\/local\/)/i;

function isHelperEntityActive(entity: HassEntity | undefined): boolean {
  if (!entity) return false;
  const state = String(entity.state || '').trim().toLowerCase();
  return state === 'on' || state === 'true' || state === 'responding' || state === 'playing';
}

function parseKeywords(raw?: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);
}

/**
 * Determines whether the target media_player is idle, speaking TTS, or playing regular media.
 */
export function detectPlaybackKind(
  hass: HomeAssistant | undefined,
  config: MediaWaveCardConfig
): PlaybackKind {
  if (!hass || !config?.entity) {
    return 'idle';
  }

  const mode = config.mode || 'auto';
  const player = hass.states[config.entity];
  const ttsHelper = config.tts_entity ? hass.states[config.tts_entity] : undefined;
  const helperDomain = config.tts_entity ? config.tts_entity.split('.')[0] : '';
  const helperState = String(ttsHelper?.state || '').trim().toLowerCase();

  // Assist satellites often transition to 'responding' before the underlying media_player updates.
  if (helperDomain === 'assist_satellite' && helperState === 'responding' && mode !== 'media') {
    return 'tts';
  }

  const playerState = String(player?.state || '').trim().toLowerCase();
  if (playerState !== 'playing') {
    return 'idle';
  }

  if (mode === 'tts') return 'tts';
  if (mode === 'media') return 'media';

  if (isHelperEntityActive(ttsHelper)) {
    return 'tts';
  }

  const attrs = player?.attributes || {};
  const fieldsToInspect = [
    attrs.media_content_id,
    attrs.app_name,
    attrs.media_title,
    attrs.media_content_type
  ]
    .filter((val) => typeof val === 'string' && val.trim().length > 0)
    .map((val) => String(val).toLowerCase());

  if (fieldsToInspect.length === 0) {
    return 'media';
  }

  const keywords = [...BUILTIN_TTS_MARKERS, ...parseKeywords(config.tts_keywords)];
  for (const field of fieldsToInspect) {
    for (const marker of keywords) {
      if (field.includes(marker)) {
        return 'tts';
      }
    }
  }

  return 'media';
}

/**
 * Returns a normalized amplitude multiplier in [0.45, 1.0] when volume reactivity is enabled.
 */
export function getVolumeFactor(stateObj: HassEntity | undefined, volumeReactive = true): number {
  if (!volumeReactive || !stateObj) {
    return 1.0;
  }

  const vol = stateObj.attributes?.volume_level;
  if (typeof vol !== 'number' || Number.isNaN(vol)) {
    return 1.0;
  }

  const clamped = Math.max(0, Math.min(1, vol));
  return 0.45 + 0.55 * clamped;
}

function sanitizeSubtitleText(raw: unknown, rejectUrlsAndFiles: boolean): string | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (INVALID_TEXT_VALUES.has(text.toLowerCase())) {
    return null;
  }

  if (rejectUrlsAndFiles) {
    if (URL_LIKE_REGEX.test(text) || AUDIO_EXT_REGEX.test(text)) {
      return null;
    }
  }

  return text;
}

/**
 * Resolves the active TTS subtitle from tts_subtitle_entity (or media_title fallback).
 */
export function getTtsSubtitle(
  hass: HomeAssistant | undefined,
  config: MediaWaveCardConfig
): string | null {
  if (!hass || config.show_tts_subtitle === false) {
    return null;
  }

  if (config.tts_subtitle_entity) {
    const subtitleObj = hass.states[config.tts_subtitle_entity];
    if (!subtitleObj) return null;

    const rawValue = config.tts_subtitle_attribute
      ? subtitleObj.attributes?.[config.tts_subtitle_attribute]
      : subtitleObj.state;

    return sanitizeSubtitleText(rawValue, false);
  }

  if (config.show_tts_subtitle === true && config.entity) {
    const player = hass.states[config.entity];
    return sanitizeSubtitleText(player?.attributes?.media_title, true);
  }

  return null;
}
