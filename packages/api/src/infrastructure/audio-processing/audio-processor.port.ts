import { ProbeResult, ProcessingFinding } from '@nava/domain';

export interface ProcessAudioInput {
  inputPath: string;
  originalName: string;
  workDir: string;
  targetLufs: number;
  /** auditions/samples only need a streaming rendition, not a full master chain */
  renditions: ('master' | 'stream_hq' | 'stream_lq')[];
}

export interface ProcessAudioOutput {
  probe: ProbeResult;
  loudnessBefore: number | null;
  loudnessAfter: number | null;
  findings: ProcessingFinding[];
  outputs: { rendition: 'master' | 'stream_hq' | 'stream_lq'; path: string; contentType: string }[];
}

/**
 * Audio processing (probe → validate → normalize → renditions). Runs
 * asynchronously in the job runner; implementations must not touch the
 * database or the business state.
 */
export abstract class AudioProcessor {
  abstract probe(inputPath: string, originalName: string): Promise<ProbeResult>;
  abstract process(input: ProcessAudioInput): Promise<ProcessAudioOutput>;
}
