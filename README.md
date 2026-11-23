# Media Wave Card

[![HACS Validation](https://github.com/Lean724/media-wave-card/actions/workflows/validate.yaml/badge.svg)](https://github.com/Lean724/media-wave-card/actions/workflows/validate.yaml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A minimalist, 24/7 wallpanel-optimized Lovelace wave visualizer card for Home Assistant `media_player` entities.

`media-wave-card` automatically distinguishes **TTS voice announcements** (rendered as layered organic Siri/Alexa-style voice waves) from **regular media playback** (rendered as classic music-player wave visualizations with multiple selectable styles), and drops to **0% CPU** when idle.

---

## Features

- **Dual Visual Language:**
  - **TTS Mode:** Multi-layered organic sine waves with speech-cadence modulation and customizable gradient colors.
  - **Media Mode:** Classic music-player waveform with 4 selectable styles: `sine`, `harmonic`, `bars`, and `pulse`, with optional `volume_level` reactivity.
- **Smart TTS Detection:**
  - `auto` mode inspects `media_content_id`, `app_name`, `media_title`, and `media_content_type` for TTS indicators (e.g. `/api/tts_proxy/`, `media-source://tts`, `piper`, `cloud_say`, plus custom `tts_keywords`).
  - Optional `tts_entity` (`assist_satellite`, `input_boolean`, or `binary_sensor`) for integrations that mask TTS URLs (such as Sonos, Alexa, or Cast).
  - Manual override (`tts` or `media`) when a speaker has a dedicated role.
- **TTS Subtitle (`tts_subtitle`):**
  - Displays the spoken announcement text during TTS playback from a dedicated `tts_subtitle_entity` (and optional `tts_subtitle_attribute`) or automatically falls back to `media_title` when readable.
- **Compact & Sections-Ready (`1x4` / `1x2`):**
  - Native `getGridOptions()` defaults to `1x4` (`rows: 1, columns: 4`) and scales cleanly down to `1x2` (`min_rows: 1, min_columns: 2`) or larger layouts.
  - Optional `transparent: true` removes card background, border, and shadow for seamless wallpanel embedding.
- **Built for Wallpanels (24/7):**
  - Lightweight HTML5 `<canvas>` 2D renderer without expensive GPU `shadowBlur`.
  - Stops `requestAnimationFrame` completely when settled in `idle`, when the tab is hidden (`visibilitychange`), or when scrolled offscreen (`IntersectionObserver`).
  - Capped `devicePixelRatio` (`<= 2`) and selectable `fps_limit` (`60` or `30` FPS).
  - Idle behaviors (`flat`, `dim`, or `hidden`) including OLED burn-in friendly `hidden`.
- **Full Visual Editor & 10-Language i18n:**
  - Configured directly from the Home Assistant UI (`ha-form`) with support for `en`, `es`, `zh-Hans`, `de`, `it`, `fr`, `pt`, `ru`, `pl`, and `nl`.

---

## Installation

### Option 1: HACS (Custom Repository)

1. Open **HACS** in your Home Assistant instance.
2. Go to **Frontend** (or **Dashboard**), click the three-dot menu in the top-right corner, and select **Custom repositories**.
3. Add repository URL: `https://github.com/Lean724/media-wave-card`
4. Select category: **Dashboard** (or **Lovelace** / **Plugin** depending on your HACS version).
5. Click **Add**, search for **Media Wave Card**, and click **Download**.
6. Reload your browser when prompted.

### Option 2: Manual Installation

1. Download [`media-wave-card.js`](media-wave-card.js) from the repository root or latest release.
2. Copy it to `/config/www/media-wave-card.js` on your Home Assistant server.
3. Add the resource in **Settings → Dashboards → Resources**:
   - **URL:** `/local/media-wave-card.js`
   - **Resource type:** `JavaScript Module`

---

## Configuration

You can configure the card using the Home Assistant visual card editor or via YAML.

### Basic Example

```yaml
type: custom:media-wave-card
entity: media_player.living_room_speaker
```

### Wallpanel TTS & Media Example

```yaml
type: custom:media-wave-card
entity: media_player.wallpanel_speaker
mode: auto
media_style: sine
idle_behavior: hidden
transparent: true
volume_reactive: true
fps_limit: 30
show_tts_subtitle: true
tts_subtitle_entity: input_text.last_tts_message
tts_entity: input_boolean.tts_speaking
tts_colors:
  - '#38bdf8'
  - '#818cf8'
  - '#c084fc'
tap_action: more-info
```

### Configuration Options

| Option | Type | Default | Description |
|---|---|---|---|
| `entity` | `string` | **Required** | `media_player` entity ID to visualize. |
| `mode` | `string` | `'auto'` | Detection mode: `'auto'`, `'tts'`, or `'media'`. |
| `media_style` | `string` | `'sine'` | Visualizer style during non-TTS playback: `'sine'`, `'harmonic'`, `'bars'`, or `'pulse'`. |
| `idle_behavior` | `string` | `'flat'` | Appearance when idle: `'flat'`, `'dim'`, or `'hidden'`. |
| `tts_entity` | `string` | — | Optional `assist_satellite`, `input_boolean`, or `binary_sensor` indicating active TTS speech. |
| `tts_keywords` | `string` | — | Comma-separated keywords matched against `media_content_id`, `app_name`, or `media_title` to detect TTS. |
| `show_tts_subtitle` | `boolean` | `false` (auto `true` if `tts_subtitle_entity` is set) | Display TTS message subtitle when speaking (automatically hidden on very narrow widths `< 140px`). |
| `tts_subtitle_entity` | `string` | — | Optional `input_text` or `sensor` holding the spoken TTS text. |
| `tts_subtitle_attribute` | `string` | — | Optional attribute name on `tts_subtitle_entity` containing the subtitle text. |
| `tts_colors` | `string[]` | `['#38bdf8', '#818cf8', '#c084fc']` | Up to 3 CSS colors used for layered TTS voice waves. |
| `media_color` | `string` | Theme `--primary-color` | CSS color used for classic media playback styles. |
| `volume_reactive` | `boolean` | `true` | Scale wave amplitude based on the player's `volume_level`. |
| `transparent` | `boolean` | `false` | Remove card background, border, and box shadow. |
| `fps_limit` | `number` | `60` | Maximum animation frame rate (`60` or `30`). Use `30` on low-power wallpanel tablets. |
| `tap_action` | `string` | `'more-info'` | Action when tapping the card: `'more-info'`, `'play-pause'`, `'stop'`, or `'none'`. |

---

## Development

```bash
npm install
npm run typecheck
npm run build
npm test
```

## License

MIT License — see [LICENSE](LICENSE).
