/** How many bars a voice note's waveform has (components/ui/voice-note.tsx, message_attachments.waveform). */
export const VOICE_WAVEFORM_BARS = 48;

/** A waveform as stored: at most VOICE_WAVEFORM_BARS whole numbers from 0 to 100. */
export const isVoiceWaveform = (value: unknown): value is number[] =>
  Array.isArray(value) && value.length <= VOICE_WAVEFORM_BARS && value.every((v) => Number.isInteger(v) && v >= 0 && v <= 100);
