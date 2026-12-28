export const VOICE_WAVEFORM_BARS = 48;

export const isVoiceWaveform = (value: unknown): value is number[] =>
  Array.isArray(value) && value.length <= VOICE_WAVEFORM_BARS && value.every((v) => Number.isInteger(v) && v >= 0 && v <= 100);
