/**
 * Audio assets. The business model distinguishes what an asset *is*; where it
 * is stored is an infrastructure concern behind a storage port. No asset is
 * ever publicly addressable: playback goes through short-lived, authorized
 * grants issued by the application.
 */
export enum AudioAssetKind {
  ORIGINAL_UPLOAD = 'original_upload', // the narrator's master file (never streamed)
  PROCESSED_MASTER = 'processed_master', // loudness-normalized master
  STREAM_HQ = 'stream_hq', // published streaming rendition
  STREAM_LQ = 'stream_lq', // low-bandwidth streaming rendition
  DOWNLOAD = 'download', // offline rendition for entitled users (if allowed)
  AUDITION = 'audition',
  VOICE_SAMPLE = 'voice_sample',
  PROPOSAL_SAMPLE = 'proposal_sample',
  REFERENCE_SAMPLE = 'reference_sample', // platform-provided examples of styles
}

export enum AudioAssetStatus {
  PENDING_UPLOAD = 'pending_upload',
  STORED = 'stored',
  PROCESSING = 'processing',
  READY = 'ready',
  FAILED = 'failed',
}

export enum ProcessingJobStatus {
  QUEUED = 'queued',
  RUNNING = 'running',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
}

export interface MasterFileRequirements {
  formats: readonly string[];
  minSampleRate: number;
  minBitDepth: number;
  maxBytes: number;
  targetLufs: number;
  edgeSilenceSeconds: number;
}

export const PRODUCTION_MASTER_REQUIREMENTS: MasterFileRequirements = {
  formats: ['wav', 'flac'],
  minSampleRate: 44_100,
  minBitDepth: 24,
  maxBytes: 2 * 1024 ** 3,
  targetLufs: -19,
  edgeSilenceSeconds: 0.5,
};

export const AUDITION_REQUIREMENTS: MasterFileRequirements = {
  formats: ['wav', 'flac', 'mp3', 'm4a', 'ogg'],
  minSampleRate: 44_100,
  minBitDepth: 16,
  maxBytes: 200 * 1024 ** 2,
  targetLufs: -19,
  edgeSilenceSeconds: 0,
};

export const fileExtension = (name: string): string =>
  (name.split('.').pop() ?? '').toLowerCase();

/** Pre-upload check on declared metadata (cheap, before bytes are sent). */
export function precheckUpload(
  file: { name: string; sizeBytes: number },
  req: MasterFileRequirements,
): string[] {
  const issues: string[] = [];
  if (!req.formats.includes(fileExtension(file.name))) issues.push('unsupported_format');
  if (file.sizeBytes <= 0) issues.push('empty_file');
  if (file.sizeBytes > req.maxBytes) issues.push('file_too_large');
  return issues;
}

export interface ProbeResult {
  format: string;
  durationSeconds: number;
  sampleRate: number;
  bitDepth: number | null;
  channels: number;
  integratedLufs: number | null;
}

export interface ProcessingFinding {
  severity: 'error' | 'warning';
  code: string;
  atSeconds?: number;
  endSeconds?: number;
  detail?: string;
}

/** Validation after probing the stored file. Errors fail processing; warnings go to the reviewer. */
export function validateProbe(p: ProbeResult, req: MasterFileRequirements): ProcessingFinding[] {
  const f: ProcessingFinding[] = [];
  if (!req.formats.includes(p.format)) f.push({ severity: 'error', code: 'unsupported_format' });
  if (p.sampleRate < req.minSampleRate)
    f.push({ severity: 'error', code: 'sample_rate_too_low', detail: `${p.sampleRate}` });
  if (p.bitDepth !== null && p.bitDepth < req.minBitDepth)
    f.push({ severity: 'error', code: 'bit_depth_too_low', detail: `${p.bitDepth}` });
  if (p.durationSeconds < 1) f.push({ severity: 'error', code: 'too_short' });
  return f;
}
