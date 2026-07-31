class ExponeVadProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.speaking = false;
    this.quietFrames = 0;
  }

  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!samples) return true;
    let sum = 0;
    for (let index = 0; index < samples.length; index += 1) sum += samples[index] * samples[index];
    const rms = Math.sqrt(sum / samples.length);
    if (rms > 0.025) {
      this.quietFrames = 0;
      if (!this.speaking) {
        this.speaking = true;
        this.port.postMessage({ type: "speech_started", rms });
      }
    } else if (this.speaking) {
      this.quietFrames += 1;
      if (this.quietFrames > 18) {
        this.speaking = false;
        this.quietFrames = 0;
        this.port.postMessage({ type: "speech_ended", rms });
      }
    }
    return true;
  }
}

registerProcessor("expone-vad", ExponeVadProcessor);
