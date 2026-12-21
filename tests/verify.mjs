import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

console.log('--- RUNNING MEDIA-WAVE-CARD VERIFICATION ---');

// 1. Verify 10 required language files and exact key parity with en.json
const languages = ['en', 'es', 'zh_Hans', 'de', 'it', 'fr', 'pt', 'ru', 'pl', 'nl'];
const langDir = path.join(rootDir, 'src', 'localize', 'languages');
const loadedLangs = {};

for (const lang of languages) {
  const filePath = path.join(langDir, `${lang}.json`);
  assert.ok(fs.existsSync(filePath), `Missing translation file: ${filePath}`);
  loadedLangs[lang] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function collectKeyPaths(obj, prefix = '') {
  const paths = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      paths.push(...collectKeyPaths(value, fullKey));
    } else {
      paths.push(fullKey);
    }
  }
  return paths;
}

function getByPath(obj, dotPath) {
  return dotPath.split('.').reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), obj);
}

const enKeys = collectKeyPaths(loadedLangs.en);
assert.ok(enKeys.length >= 25, 'Expected translation keys in en.json');

for (const lang of languages) {
  const keys = new Set(collectKeyPaths(loadedLangs[lang]));
  for (const keyPath of enKeys) {
    assert.ok(keys.has(keyPath), `Language '${lang}' missing key '${keyPath}'`);
    const val = getByPath(loadedLangs[lang], keyPath);
    assert.ok(typeof val === 'string' && val.trim().length > 0, `Language '${lang}' empty key '${keyPath}'`);
  }
  for (const extraKey of keys) {
    assert.ok(enKeys.includes(extraKey), `Language '${lang}' has unexpected key '${extraKey}'`);
  }
}
console.log(`✓ All 10 languages verified (${enKeys.length} keys each, 100% parity).`);

// 2. Verify hacs.json
const hacsPath = path.join(rootDir, 'hacs.json');
assert.ok(fs.existsSync(hacsPath), 'Missing hacs.json');
const hacsJson = JSON.parse(fs.readFileSync(hacsPath, 'utf8'));
assert.equal(hacsJson.filename, 'media-wave-card.js', 'hacs.json filename mismatch');
assert.equal(hacsJson.render_readme, true, 'hacs.json render_readme must be true');
console.log('✓ hacs.json validated.');

// 3. Verify dist/media-wave-card.js and root media-wave-card.js exist and match byte-for-byte
const distBundlePath = path.join(rootDir, 'dist', 'media-wave-card.js');
const rootBundlePath = path.join(rootDir, 'media-wave-card.js');
assert.ok(fs.existsSync(distBundlePath), 'Missing dist/media-wave-card.js');
assert.ok(fs.existsSync(rootBundlePath), 'Missing root media-wave-card.js');

const distBuf = fs.readFileSync(distBundlePath);
const rootBuf = fs.readFileSync(rootBundlePath);
assert.ok(distBuf.length > 5000, 'Bundle unexpectedly small');
assert.equal(Buffer.compare(distBuf, rootBuf), 0, 'dist/media-wave-card.js and root media-wave-card.js differ');

const bundleText = distBuf.toString('utf8');
assert.ok(bundleText.includes('media-wave-card'), 'Bundle missing media-wave-card registration');
assert.ok(bundleText.includes('media-wave-card-editor'), 'Bundle missing media-wave-card-editor registration');
assert.ok(bundleText.includes('getGridOptions'), 'Bundle missing getGridOptions');
assert.ok(bundleText.includes('hass-action'), 'Bundle missing hass-action dispatch');
assert.ok(bundleText.includes('ui_action'), 'Bundle missing ui_action selector');
console.log(`✓ Bundles verified (${distBuf.length} bytes, byte-identical, custom elements present).`);

// 3b. Verify action-gesture-controller helpers (hasAnyAction + legacy tap_action normalization)
const actionTsPath = path.join(rootDir, 'src', 'action-gesture-controller.ts');
const actionCompiled = ts.transpileModule(fs.readFileSync(actionTsPath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2021 }
});
const tmpActionFile = path.join(os.tmpdir(), `media-wave-actions-${Date.now()}.mjs`);
fs.writeFileSync(tmpActionFile, actionCompiled.outputText, 'utf8');
try {
  const { hasAnyAction, normalizeLegacyTapAction } = await import(pathToFileURL(tmpActionFile).href);
  assert.equal(hasAnyAction({ tap_action: { action: 'none' }, double_tap_action: { action: 'none' }, hold_action: { action: 'none' } }), false);
  assert.equal(hasAnyAction({ tap_action: { action: 'more-info' } }), true);
  assert.equal(hasAnyAction({ hold_action: { action: 'toggle' } }), true);
  assert.deepEqual(normalizeLegacyTapAction('none', 'media_player.salon'), { action: 'none' });
  assert.deepEqual(normalizeLegacyTapAction('more-info', 'media_player.salon'), { action: 'more-info' });
  assert.deepEqual(normalizeLegacyTapAction('play-pause', 'media_player.salon'), {
    action: 'perform-action',
    perform_action: 'media_player.media_play_pause',
    target: { entity_id: 'media_player.salon' }
  });
  assert.deepEqual(normalizeLegacyTapAction('stop', 'media_player.salon'), {
    action: 'perform-action',
    perform_action: 'media_player.media_stop',
    target: { entity_id: 'media_player.salon' }
  });
  assert.deepEqual(normalizeLegacyTapAction({ action: 'navigate', navigation_path: '/lovelace/0' }), {
    action: 'navigate',
    navigation_path: '/lovelace/0'
  });
  console.log('✓ ActionGestureController helpers & legacy tap_action normalization verified.');
} finally {
  if (fs.existsSync(tmpActionFile)) fs.unlinkSync(tmpActionFile);
}

// 4. Verify core detection & subtitle logic from src/detection.ts
const detectionTsPath = path.join(rootDir, 'src', 'detection.ts');
const detectionSrc = fs.readFileSync(detectionTsPath, 'utf8');
const compiled = ts.transpileModule(detectionSrc, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2021
  }
});

const tmpFile = path.join(os.tmpdir(), `media-wave-detection-${Date.now()}.mjs`);
fs.writeFileSync(tmpFile, compiled.outputText, 'utf8');

try {
  const { detectPlaybackKind, getVolumeFactor, getTtsSubtitle } = await import(pathToFileURL(tmpFile).href);

  const makeHass = (states) => ({
    states,
    language: 'en',
    callService: async () => {}
  });

  // Idle when paused/idle
  assert.equal(
    detectPlaybackKind(
      makeHass({ 'media_player.salon': { entity_id: 'media_player.salon', state: 'idle', attributes: {} } }),
      { type: 'custom:media-wave-card', entity: 'media_player.salon' }
    ),
    'idle'
  );

  // Regular media playback
  assert.equal(
    detectPlaybackKind(
      makeHass({
        'media_player.salon': {
          entity_id: 'media_player.salon',
          state: 'playing',
          attributes: { app_name: 'Spotify', media_title: 'Midnight City' }
        }
      }),
      { type: 'custom:media-wave-card', entity: 'media_player.salon', mode: 'auto' }
    ),
    'media'
  );

  // TTS detection via media_content_id proxy URL
  assert.equal(
    detectPlaybackKind(
      makeHass({
        'media_player.salon': {
          entity_id: 'media_player.salon',
          state: 'playing',
          attributes: { media_content_id: 'https://ha.local/api/tts_proxy/abc123.mp3' }
        }
      }),
      { type: 'custom:media-wave-card', entity: 'media_player.salon', mode: 'auto' }
    ),
    'tts'
  );

  // TTS detection via custom keyword
  assert.equal(
    detectPlaybackKind(
      makeHass({
        'media_player.salon': {
          entity_id: 'media_player.salon',
          state: 'playing',
          attributes: { media_title: 'Doorbell chime voice' }
        }
      }),
      {
        type: 'custom:media-wave-card',
        entity: 'media_player.salon',
        mode: 'auto',
        tts_keywords: 'doorbell, intercom'
      }
    ),
    'tts'
  );

  // Assist satellite responding triggers TTS even when media_player lags behind
  assert.equal(
    detectPlaybackKind(
      makeHass({
        'media_player.salon': { entity_id: 'media_player.salon', state: 'idle', attributes: {} },
        'assist_satellite.kitchen': { entity_id: 'assist_satellite.kitchen', state: 'responding', attributes: {} }
      }),
      {
        type: 'custom:media-wave-card',
        entity: 'media_player.salon',
        tts_entity: 'assist_satellite.kitchen',
        mode: 'auto'
      }
    ),
    'tts'
  );

  // input_boolean helper forces TTS while playing, stays idle when not playing
  assert.equal(
    detectPlaybackKind(
      makeHass({
        'media_player.salon': { entity_id: 'media_player.salon', state: 'idle', attributes: {} },
        'input_boolean.tts_active': { entity_id: 'input_boolean.tts_active', state: 'on', attributes: {} }
      }),
      {
        type: 'custom:media-wave-card',
        entity: 'media_player.salon',
        tts_entity: 'input_boolean.tts_active',
        mode: 'auto'
      }
    ),
    'idle'
  );

  assert.equal(
    detectPlaybackKind(
      makeHass({
        'media_player.salon': { entity_id: 'media_player.salon', state: 'playing', attributes: {} },
        'input_boolean.tts_active': { entity_id: 'input_boolean.tts_active', state: 'on', attributes: {} }
      }),
      {
        type: 'custom:media-wave-card',
        entity: 'media_player.salon',
        tts_entity: 'input_boolean.tts_active',
        mode: 'auto'
      }
    ),
    'tts'
  );

  // Forced manual overrides
  assert.equal(
    detectPlaybackKind(
      makeHass({
        'media_player.salon': {
          entity_id: 'media_player.salon',
          state: 'playing',
          attributes: { media_content_id: '/api/tts_proxy/test.mp3' }
        }
      }),
      { type: 'custom:media-wave-card', entity: 'media_player.salon', mode: 'media' }
    ),
    'media'
  );

  assert.equal(
    detectPlaybackKind(
      makeHass({
        'media_player.salon': {
          entity_id: 'media_player.salon',
          state: 'playing',
          attributes: { app_name: 'Spotify' }
        }
      }),
      { type: 'custom:media-wave-card', entity: 'media_player.salon', mode: 'tts' }
    ),
    'tts'
  );

  // Volume reactivity
  assert.equal(
    getVolumeFactor({ entity_id: 'media_player.salon', state: 'playing', attributes: { volume_level: 0 } }, true),
    0.45
  );
  assert.equal(
    getVolumeFactor({ entity_id: 'media_player.salon', state: 'playing', attributes: { volume_level: 1 } }, true),
    1.0
  );
  assert.equal(
    getVolumeFactor({ entity_id: 'media_player.salon', state: 'playing', attributes: { volume_level: 0.2 } }, false),
    1.0
  );

  // Subtitles: entity state, attribute, unknown filtering, and media_title fallback
  assert.equal(
    getTtsSubtitle(
      makeHass({
        'media_player.salon': { entity_id: 'media_player.salon', state: 'playing', attributes: {} },
        'input_text.last_tts': { entity_id: 'input_text.last_tts', state: 'Front door opened', attributes: {} }
      }),
      {
        type: 'custom:media-wave-card',
        entity: 'media_player.salon',
        tts_subtitle_entity: 'input_text.last_tts'
      }
    ),
    'Front door opened'
  );

  assert.equal(
    getTtsSubtitle(
      makeHass({
        'media_player.salon': { entity_id: 'media_player.salon', state: 'playing', attributes: {} },
        'sensor.voice_status': {
          entity_id: 'sensor.voice_status',
          state: 'ok',
          attributes: { spoken_text: 'Dinner is ready' }
        }
      }),
      {
        type: 'custom:media-wave-card',
        entity: 'media_player.salon',
        tts_subtitle_entity: 'sensor.voice_status',
        tts_subtitle_attribute: 'spoken_text'
      }
    ),
    'Dinner is ready'
  );

  assert.equal(
    getTtsSubtitle(
      makeHass({
        'media_player.salon': {
          entity_id: 'media_player.salon',
          state: 'playing',
          attributes: { media_title: 'abc12345.mp3' }
        }
      }),
      {
        type: 'custom:media-wave-card',
        entity: 'media_player.salon',
        show_tts_subtitle: true
      }
    ),
    null
  );

  assert.equal(
    getTtsSubtitle(
      makeHass({
        'media_player.salon': {
          entity_id: 'media_player.salon',
          state: 'playing',
          attributes: { media_title: 'Good morning, time to wake up' }
        }
      }),
      {
        type: 'custom:media-wave-card',
        entity: 'media_player.salon',
        show_tts_subtitle: true
      }
    ),
    'Good morning, time to wake up'
  );

  console.log('✓ Detection, volume factor, and TTS subtitle logic verified.');
} finally {
  if (fs.existsSync(tmpFile)) {
    fs.unlinkSync(tmpFile);
  }
}

console.log('--- ALL VERIFICATION CHECKS PASSED ---');
