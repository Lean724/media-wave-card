import { IdleBehavior, MediaWaveStyle, PlaybackKind } from './types';

export interface RenderOptions {
  kind: PlaybackKind;
  mediaStyle: MediaWaveStyle;
  idleBehavior: IdleBehavior;
  ttsColors: string[];
  mediaColor: string;
  idleColor: string;
  volumeFactor: number;
}

interface TtsLayer {
  freq: number;
  speed: number;
  phaseOffset: number;
  ampScale: number;
  lineWidth: number;
  alpha: number;
  colorIndex: number;
}

const DEFAULT_TTS_COLORS = ['#38bdf8', '#818cf8', '#c084fc'];

const TTS_LAYERS: TtsLayer[] = [
  { freq: 1.65, speed: 3.1, phaseOffset: 0.0, ampScale: 1.0, lineWidth: 2.4, alpha: 0.95, colorIndex: 0 },
  { freq: 2.35, speed: -2.4, phaseOffset: 1.3, ampScale: 0.82, lineWidth: 2.0, alpha: 0.78, colorIndex: 1 },
  { freq: 3.25, speed: 3.9, phaseOffset: 2.6, ampScale: 0.62, lineWidth: 1.7, alpha: 0.68, colorIndex: 2 },
  { freq: 4.15, speed: -3.3, phaseOffset: 4.1, ampScale: 0.44, lineWidth: 1.35, alpha: 0.55, colorIndex: 0 }
];

/**
 * Wallpanel-optimized HTML5 Canvas 2D waveform renderer.
 * Avoids costly GPU shadowBlur passes and settles cleanly to 0% CPU in idle state.
 */
export class WaveRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private phase = 0;
  private currentAmp = 0;
  private lastKind: 'tts' | 'media' = 'media';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
  }

  public resize(width: number, height: number): void {
    const safeWidth = Math.max(1, Math.floor(width));
    const safeHeight = Math.max(1, Math.floor(height));
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);

    if (safeWidth === this.width && safeHeight === this.height && nextDpr === this.dpr) {
      return;
    }

    this.width = safeWidth;
    this.height = safeHeight;
    this.dpr = nextDpr;

    this.canvas.width = Math.floor(safeWidth * nextDpr);
    this.canvas.height = Math.floor(safeHeight * nextDpr);

    if (this.ctx) {
      this.ctx.setTransform(nextDpr, 0, 0, nextDpr, 0, 0);
    }
  }

  public isSettled(kind: PlaybackKind): boolean {
    return kind === 'idle' && this.currentAmp <= 0.002;
  }

  public snapToIdle(options: RenderOptions): void {
    this.currentAmp = 0;
    this.renderFrame(0, options);
  }

  public renderFrame(dtSeconds: number, options: RenderOptions): void {
    const ctx = this.ctx;
    if (!ctx || this.width <= 0 || this.height <= 0) return;

    const clampedDt = Math.min(Math.max(dtSeconds, 0), 0.1);
    const targetAmp = options.kind === 'idle' ? 0 : options.volumeFactor;
    const smoothSpeed = options.kind === 'idle' ? 7.5 : 10.0;

    if (clampedDt > 0) {
      const factor = 1 - Math.exp(-smoothSpeed * clampedDt);
      this.currentAmp += (targetAmp - this.currentAmp) * factor;
      this.phase += clampedDt;
    }

    if (options.kind === 'idle' && this.currentAmp < 0.003) {
      this.currentAmp = 0;
    }

    if (options.kind !== 'idle') {
      this.lastKind = options.kind;
    }

    ctx.clearRect(0, 0, this.width, this.height);

    if (this.currentAmp <= 0.002) {
      this.drawIdle(ctx, options);
      return;
    }

    const activeKind = options.kind === 'idle' ? this.lastKind : options.kind;
    if (activeKind === 'tts') {
      this.drawTtsWave(ctx, options);
    } else {
      this.drawMediaWave(ctx, options);
    }
  }

  private drawIdle(ctx: CanvasRenderingContext2D, options: RenderOptions): void {
    if (options.idleBehavior === 'hidden') {
      return;
    }

    const midY = this.height / 2;
    const alpha = options.idleBehavior === 'dim' ? 0.14 : 0.32;
    const lineWidth = options.idleBehavior === 'dim' ? 1 : 1.5;

    ctx.save();
    ctx.strokeStyle = options.idleColor;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(4, midY);
    ctx.lineTo(this.width - 4, midY);
    ctx.stroke();
    ctx.restore();
  }

  private drawTtsWave(ctx: CanvasRenderingContext2D, options: RenderOptions): void {
    const w = this.width;
    const h = this.height;
    const midY = h / 2;
    const maxAmp = Math.max(4, h * 0.38) * this.currentAmp;
    const palette = this.resolveTtsPalette(options.ttsColors);

    // Speech-like cadence modulator: syllabic peaks and natural micro-pauses
    const t = this.phase;
    const cadence =
      0.62 +
      0.22 * Math.sin(t * 5.2) +
      0.16 * Math.sin(t * 11.4 + 1.1);

    const step = w <= 180 ? 2 : 3;

    const gradient = ctx.createLinearGradient(0, 0, w, 0);
    gradient.addColorStop(0, palette[0]);
    gradient.addColorStop(0.5, palette[1]);
    gradient.addColorStop(1, palette[2]);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < TTS_LAYERS.length; i++) {
      const layer = TTS_LAYERS[i];
      const layerStroke = i === 0 ? gradient : palette[layer.colorIndex % palette.length];
      const layerPhase = t * layer.speed + layer.phaseOffset;

      ctx.beginPath();
      for (let x = 0; x <= w; x += step) {
        const u = x / w;
        const envelope = Math.pow(Math.sin(Math.PI * u), 1.6);
        const yOffset =
          Math.sin(u * Math.PI * 2 * layer.freq + layerPhase) *
          maxAmp *
          layer.ampScale *
          cadence *
          envelope;

        const y = midY + yOffset;
        if (x === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }

      // Soft halo pass without expensive shadowBlur
      ctx.strokeStyle = layerStroke;
      ctx.globalAlpha = layer.alpha * 0.22;
      ctx.lineWidth = layer.lineWidth * 2.8;
      ctx.stroke();

      // Crisp core stroke
      ctx.globalAlpha = layer.alpha;
      ctx.lineWidth = layer.lineWidth;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawMediaWave(ctx: CanvasRenderingContext2D, options: RenderOptions): void {
    switch (options.mediaStyle) {
      case 'harmonic':
        this.drawMediaHarmonic(ctx, options.mediaColor);
        break;
      case 'bars':
        this.drawMediaBars(ctx, options.mediaColor);
        break;
      case 'pulse':
        this.drawMediaPulse(ctx, options.mediaColor);
        break;
      case 'sine':
      default:
        this.drawMediaSine(ctx, options.mediaColor);
        break;
    }
  }

  private drawMediaSine(ctx: CanvasRenderingContext2D, color: string): void {
    const w = this.width;
    const h = this.height;
    const midY = h / 2;
    const maxAmp = Math.max(4, h * 0.34) * this.currentAmp;
    const t = this.phase;
    const step = w <= 180 ? 2 : 3;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Subtle secondary harmonic echo
    ctx.beginPath();
    for (let x = 0; x <= w; x += step) {
      const u = x / w;
      const env = Math.pow(Math.sin(Math.PI * u), 0.7);
      const y = midY + Math.sin(u * Math.PI * 4 - t * 3.4 + 1.1) * maxAmp * 0.55 * env;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Primary classic oscilloscope sine wave
    ctx.beginPath();
    for (let x = 0; x <= w; x += step) {
      const u = x / w;
      const env = Math.pow(Math.sin(Math.PI * u), 0.7);
      const y = midY + Math.sin(u * Math.PI * 3.5 + t * 4.4) * maxAmp * env;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 5.5;
    ctx.stroke();

    ctx.globalAlpha = 0.95;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
  }

  private drawMediaHarmonic(ctx: CanvasRenderingContext2D, color: string): void {
    const w = this.width;
    const h = this.height;
    const midY = h / 2;
    const maxAmp = Math.max(4, h * 0.35) * this.currentAmp;
    const t = this.phase;
    const step = w <= 180 ? 2 : 3;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const ribbons = [
      { freq: 2.2, speed: 3.1, amp: 1.0, alpha: 0.92, width: 2.1, offset: 0 },
      { freq: 3.0, speed: -2.2, amp: 0.7, alpha: 0.5, width: 1.6, offset: 1.4 },
      { freq: 4.1, speed: 2.6, amp: 0.45, alpha: 0.3, width: 1.3, offset: 2.7 }
    ];

    for (const r of ribbons) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += step) {
        const u = x / w;
        const env = Math.sin(Math.PI * u);
        const composite =
          Math.sin(u * Math.PI * 2 * r.freq + t * r.speed + r.offset) * 0.72 +
          Math.sin(u * Math.PI * 2 * (r.freq * 1.5) - t * 1.8) * 0.28;
        const y = midY + composite * maxAmp * r.amp * env;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.globalAlpha = r.alpha;
      ctx.lineWidth = r.width;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawMediaBars(ctx: CanvasRenderingContext2D, color: string): void {
    const w = this.width;
    const h = this.height;
    const midY = h / 2;
    const maxHalfHeight = Math.max(3, h * 0.36) * this.currentAmp;
    const t = this.phase;

    const count = Math.max(10, Math.min(36, Math.floor(w / 10)));
    const padX = 6;
    const usableW = Math.max(10, w - padX * 2);
    const slotW = usableW / count;
    const barW = Math.max(2, Math.min(5, slotW * 0.52));

    ctx.save();
    ctx.fillStyle = color;

    for (let i = 0; i < count; i++) {
      const u = count === 1 ? 0.5 : i / (count - 1);
      const env = 0.35 + 0.65 * Math.sin(Math.PI * u);
      const wave =
        0.5 +
        0.3 * Math.sin(t * 5.0 + i * 0.75) +
        0.2 * Math.sin(t * 8.3 - i * 1.25);

      const halfBar = Math.max(1.5, wave * maxHalfHeight * env);
      const x = padX + i * slotW + (slotW - barW) / 2;
      const y = midY - halfBar;
      const barH = halfBar * 2;
      const radius = Math.min(barW / 2, halfBar);

      ctx.globalAlpha = 0.55 + 0.4 * wave;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, barW, barH, radius);
      } else {
        ctx.rect(x, y, barW, barH);
      }
      ctx.fill();
    }

    ctx.restore();
  }

  private drawMediaPulse(ctx: CanvasRenderingContext2D, color: string): void {
    const w = this.width;
    const h = this.height;
    const midY = h / 2;
    const maxAmp = Math.max(4, h * 0.38) * this.currentAmp;
    const t = this.phase;
    const step = w <= 180 ? 2 : 3;

    // Traveling center pulse + secondary counter-pulse
    const pulsePos = (t * 0.55) % 1;
    const pulseBeat = 0.72 + 0.28 * Math.sin(t * 6.0);

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    for (let x = 0; x <= w; x += step) {
      const u = x / w;
      const dist = Math.abs(u - pulsePos);
      const wrappedDist = Math.min(dist, 1 - dist);
      const packet = Math.exp(-Math.pow(wrappedDist * 9.0, 2));
      const edgeFade = Math.sin(Math.PI * u);
      const y =
        midY +
        Math.sin(u * Math.PI * 10 - t * 9.5) * maxAmp * packet * pulseBeat * edgeFade;

      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 5.5;
    ctx.stroke();

    ctx.globalAlpha = 0.95;
    ctx.lineWidth = 2.0;
    ctx.stroke();
    ctx.restore();
  }

  private resolveTtsPalette(colors: string[]): string[] {
    const valid = (colors || []).filter((c) => typeof c === 'string' && c.trim().length > 0);
    if (valid.length === 0) return DEFAULT_TTS_COLORS;
    if (valid.length === 1) return [valid[0], valid[0], valid[0]];
    if (valid.length === 2) return [valid[0], valid[1], valid[0]];
    return valid.slice(0, 3);
  }
}
