import { Injectable } from '@nestjs/common';
import { execFile } from 'child_process';
import { promises as fs } from 'fs';
import { join } from 'path';
import { promisify } from 'util';
import { ProbeResult, ProcessingFinding, fileExtension } from '@nava/domain';
import { appConfig } from 'src/core/config/app-config';
import { AudioProcessor, ProcessAudioInput, ProcessAudioOutput } from './audio-processor.port';

const run = promisify(execFile);

interface FfprobeStream {
  codec_type: string;
  sample_rate?: string;
  channels?: number;
  bits_per_raw_sample?: string;
  bits_per_sample?: number;
}

/** Production processor using ffmpeg/ffprobe (EBU R128 loudness normalization). */
@Injectable()
export class FfmpegAudioProcessor extends AudioProcessor {
  private readonly cfg = appConfig().audio;

  async probe(inputPath: string, originalName: string): Promise<ProbeResult> {
    const { stdout } = await run(this.cfg.ffprobePath, [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_streams',
      '-show_format',
      inputPath,
    ]);
    const json = JSON.parse(stdout) as { streams: FfprobeStream[]; format: { duration: string } };
    const audio = json.streams.find((s) => s.codec_type === 'audio');
    if (!audio) throw new Error('no audio stream');
    const bits = Number(audio.bits_per_raw_sample || audio.bits_per_sample || 0);
    return {
      format: fileExtension(originalName),
      durationSeconds: Math.round(Number(json.format.duration)),
      sampleRate: Number(audio.sample_rate ?? 0),
      bitDepth: bits > 0 ? bits : null,
      channels: audio.channels ?? 1,
      integratedLufs: await this.measureLoudness(inputPath),
    };
  }

  private async measureLoudness(path: string): Promise<number | null> {
    const { stderr } = await run(
      this.cfg.ffmpegPath,
      ['-hide_banner', '-i', path, '-af', 'loudnorm=print_format=json', '-f', 'null', '-'],
      { maxBuffer: 32 * 1024 * 1024 },
    );
    const match = /\{[\s\S]*"input_i"[\s\S]*\}/.exec(stderr);
    if (!match) return null;
    return Number((JSON.parse(match[0]) as { input_i: string }).input_i);
  }

  private async detectLongSilences(path: string): Promise<ProcessingFinding[]> {
    const { stderr } = await run(
      this.cfg.ffmpegPath,
      ['-hide_banner', '-i', path, '-af', 'silencedetect=noise=-50dB:d=6', '-f', 'null', '-'],
      { maxBuffer: 32 * 1024 * 1024 },
    );
    const findings: ProcessingFinding[] = [];
    const re = /silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(stderr))) {
      findings.push({
        severity: 'warning',
        code: 'long_silence',
        atSeconds: Math.round(Number(m[1])),
        endSeconds: Math.round(Number(m[2])),
      });
    }
    return findings;
  }

  async process(input: ProcessAudioInput): Promise<ProcessAudioOutput> {
    const probe = await this.probe(input.inputPath, input.originalName);
    await fs.mkdir(input.workDir, { recursive: true });
    const norm = `loudnorm=I=${input.targetLufs}:TP=-1.5:LRA=11`;
    const outputs: ProcessAudioOutput['outputs'] = [];
    const encode = async (
      args: string[],
      file: string,
      contentType: string,
      rendition: 'master' | 'stream_hq' | 'stream_lq',
    ) => {
      const path = join(input.workDir, file);
      await run(
        this.cfg.ffmpegPath,
        ['-hide_banner', '-y', '-i', input.inputPath, '-af', norm, ...args, path],
        {
          maxBuffer: 32 * 1024 * 1024,
        },
      );
      outputs.push({ rendition, path, contentType });
    };
    if (input.renditions.includes('master'))
      await encode(['-c:a', 'flac'], 'master.flac', 'audio/flac', 'master');
    if (input.renditions.includes('stream_hq'))
      await encode(
        ['-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart'],
        'hq.m4a',
        'audio/mp4',
        'stream_hq',
      );
    if (input.renditions.includes('stream_lq'))
      await encode(
        ['-ac', '1', '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart'],
        'lq.m4a',
        'audio/mp4',
        'stream_lq',
      );

    const after = outputs.length ? await this.measureLoudness(outputs[0].path) : null;
    return {
      probe,
      loudnessBefore: probe.integratedLufs,
      loudnessAfter: after,
      findings: await this.detectLongSilences(input.inputPath),
      outputs,
    };
  }
}
