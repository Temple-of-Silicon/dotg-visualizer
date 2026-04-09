export type MidiPcCallback = (programNumber: number) => void;

export class MidiEngine {
  private access: MIDIAccess | null = null;
  private onProgramChange: MidiPcCallback | null = null;
  private _connected = false;

  get connected(): boolean {
    return this._connected;
  }

  async start(onProgramChange: MidiPcCallback): Promise<void> {
    this.onProgramChange = onProgramChange;

    if (!navigator.requestMIDIAccess) {
      console.warn('Web MIDI not available');
      return;
    }

    try {
      this.access = await navigator.requestMIDIAccess();
      this._connected = true;
      this.access.inputs.forEach((input) => {
        input.onmidimessage = this.handleMessage;
      });
      // Listen for new devices
      this.access.onstatechange = () => {
        this.access!.inputs.forEach((input) => {
          input.onmidimessage = this.handleMessage;
        });
      };
    } catch (e) {
      console.warn('MIDI access denied:', e);
    }
  }

  stop(): void {
    if (this.access) {
      this.access.inputs.forEach((input) => {
        input.onmidimessage = null;
      });
    }
    this.access = null;
    this._connected = false;
    this.onProgramChange = null;
  }

  private handleMessage = (e: MIDIMessageEvent): void => {
    const [status, program] = e.data!;
    // Program Change: 0xC0-0xCF (any channel)
    if (status! >= 0xc0 && status! <= 0xcf && program !== undefined) {
      this.onProgramChange?.(program);
    }
  };
}
