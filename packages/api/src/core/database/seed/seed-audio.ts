/**
 * Generates a short, soft placeholder WAV (mock mode has no real narrations).
 * 16-bit mono PCM; a gentle two-note drone with a slow fade.
 */
export function placeholderWav(seconds = 12, sampleRate = 22_050): Buffer {
  const samples = seconds * sampleRate;
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    const t = i / sampleRate;
    const env = Math.min(1, t / 1.5) * Math.min(1, (seconds - t) / 2);
    const tremolo = 0.85 + 0.15 * Math.sin(2 * Math.PI * 0.25 * t);
    const v =
      0.18 * Math.sin(2 * Math.PI * 220 * t) +
      0.1 * Math.sin(2 * Math.PI * 329.63 * t) +
      0.05 * Math.sin(2 * Math.PI * 440 * t + Math.sin(t));
    data.writeInt16LE(Math.round(v * env * tremolo * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}
