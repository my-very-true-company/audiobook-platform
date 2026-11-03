import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import { join } from 'path';
import { ProbeResult, ProcessingFinding, fileExtension } from '@nava/domain';
import { AudioProcessor, ProcessAudioInput, ProcessAudioOutput } from './audio-processor.port';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Mock mode processor: no ffmpeg required. Reads real WAV headers when
 * present, otherwise derives plausible metadata from the file size. Produces
 * deterministic warnings so the reviewer UI has something to show.
 */
@Injectable()
export class SimulatedAudioProcessor extends AudioProcessor {
  async probe(inputPath: string, originalName: string): Promise<ProbeResult> {
    const stat = await fs.stat(inputPath);
    const format = fileExtension(originalName);
    if (format === 'wav') {
      const fh = await fs.open(inputPath, 'r');
      const header = Buffer.alloc(44);
      await fh.read(header, 0, 44, 0);
      await fh.close();
      if (header.toString('ascii', 0, 4) === 'RIFF') {
        const channels = header.readUInt16LE(22);
        const sampleRate = header.readUInt32LE(24);
        const bitDepth = header.readUInt16LE(34);
        const bytesPerSec = sampleRate * channels * (bitDepth / 8) || 1;
        return {
          format,
          channels,
          sampleRate,
          bitDepth,
          durationSeconds: Math.max(1, Math.round((stat.size - 44) / bytesPerSec)),
          integratedLufs: -16.2,
        };
      }
    }
    const lossy = ['mp3', 'm4a', 'ogg'].includes(format);
    return {
      format,
      channels: 1,
      sampleRate: 48_000,
      bitDepth: lossy ? null : 24,
      durationSeconds: Math.max(1, Math.round(stat.size / (lossy ? 16_000 : 288_000))),
      integratedLufs: -16.2,
    };
  }

  async process(input: ProcessAudioInput): Promise<ProcessAudioOutput> {
    const probe = await this.probe(input.inputPath, input.originalName);
    await sleep(2500); // feels asynchronous in the UI
    const digest = createHash('sha1').update(input.inputPath).digest();
    const findings: ProcessingFinding[] = [];
    if (probe.durationSeconds > 120 && digest[0] % 2 === 0) {
      const at = Math.floor(probe.durationSeconds * 0.26);
      findings.push({
        severity: 'warning',
        code: 'background_noise',
        atSeconds: at,
        endSeconds: at + 25,
      });
      const at2 = Math.floor(probe.durationSeconds * 0.64);
      findings.push({
        severity: 'warning',
        code: 'background_noise',
        atSeconds: at2,
        endSeconds: at2 + 12,
      });
    }
    await fs.mkdir(input.workDir, { recursive: true });
    const outputs: ProcessAudioOutput['outputs'] = [];
    for (const rendition of input.renditions) {
      const path = join(input.workDir, `${rendition}.bin`);
      await fs.copyFile(input.inputPath, path);
      const contentType =
        rendition === 'master' ? 'audio/flac' : probe.format === 'mp3' ? 'audio/mpeg' : 'audio/wav';
      outputs.push({ rendition, path, contentType });
    }
    return {
      probe,
      loudnessBefore: probe.integratedLufs,
      loudnessAfter: input.targetLufs,
      findings,
      outputs,
    };
  }
}
