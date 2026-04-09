import { type Bands, extractBands, smoothBands, zeroBands } from './bands';

export type AudioSource = 'mic' | 'system';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private stream: MediaStream | null = null;
  private frequencyData: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  private _bands: Bands = zeroBands();
  private _smoothedBands: Bands = zeroBands();
  private _activeSource: AudioSource = 'mic';

  get bands(): Readonly<Bands> {
    return this._smoothedBands;
  }

  get activeSource(): AudioSource {
    return this._activeSource;
  }

  async start(source: AudioSource = 'mic'): Promise<void> {
    this.stop();
    this._activeSource = source;

    const stream =
      source === 'mic'
        ? await navigator.mediaDevices.getUserMedia({ audio: true })
        : await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });

    this.stream = stream;
    this.ctx = new AudioContext();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.6; // less FFT smoothing = more responsive
    this.frequencyData = new Uint8Array(this.analyser.frequencyBinCount);

    this.source = this.ctx.createMediaStreamSource(stream);
    this.source.connect(this.analyser);
  }

  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.source?.disconnect();
    this.ctx?.close();
    this.ctx = null;
    this.analyser = null;
    this.source = null;
    this.stream = null;
    this._smoothedBands = zeroBands();
  }

  /** Call once per frame. Updates smoothed bands in place. */
  update(): void {
    if (!this.analyser || !this.ctx) return;

    this.analyser.getByteFrequencyData(this.frequencyData);
    this._bands = extractBands(
      this.frequencyData,
      this.ctx.sampleRate,
      this.analyser.fftSize,
    );
    smoothBands(this._smoothedBands, this._bands, 0.25); // faster response
  }
}
