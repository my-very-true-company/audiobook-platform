'use client';

import { useCallback, useRef, useState } from 'react';
import { api, get, post } from '@/lib/api';
import type { UploadSessionView } from '@/types/api';

const CHUNK = 512 * 1024;
const POLL_MS = 1500;
const POLL_TIMEOUT_MS = 120_000;

export type UploadPurpose =
  | 'episode'
  | 'audition'
  | 'voice_sample'
  | 'proposal_sample'
  | 'reference_sample';

export type ChunkedUploadPhase = 'idle' | 'uploading' | 'processing' | 'ready' | 'error';

export interface AssetStatusView {
  id: string;
  kind: string;
  status: string;
  durationSec: number;
}

export interface ChunkedUploadResult {
  assetId: string;
  durationSec: number;
}

interface StartArgs {
  purpose: UploadPurpose;
  file: File;
  contextId?: string;
  /** Resume an open session when filename + size match. */
  resume?: { id: string; filename: string; totalBytes: number } | null;
  waitUntilReady?: boolean;
}

export function useChunkedUpload() {
  const [phase, setPhase] = useState<ChunkedUploadPhase>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [assetId, setAssetId] = useState<string | null>(null);
  const abortRef = useRef(false);

  const reset = useCallback(() => {
    abortRef.current = false;
    setPhase('idle');
    setProgress(0);
    setError(null);
    setAssetId(null);
  }, []);

  const upload = useCallback(async (args: StartArgs): Promise<ChunkedUploadResult> => {
    abortRef.current = false;
    setError(null);
    setPhase('uploading');
    setProgress(0);

    try {
      let session: UploadSessionView;
      const resume = args.resume;
      if (resume && resume.filename === args.file.name && resume.totalBytes === args.file.size) {
        session = await get<UploadSessionView>(`/uploads/${resume.id}`);
      } else {
        session = await post<UploadSessionView>('/uploads', {
          purpose: args.purpose,
          contextId: args.contextId,
          filename: args.file.name,
          totalBytes: args.file.size,
        });
      }

      let offset = session.receivedBytes;
      while (offset < args.file.size) {
        if (abortRef.current) throw new Error('آپلود لغو شد');
        const slice = args.file.slice(offset, Math.min(offset + CHUNK, args.file.size));
        const buf = await slice.arrayBuffer();
        await api.put(`/uploads/${session.id}/chunks?offset=${offset}`, buf, {
          headers: { 'Content-Type': 'application/octet-stream' },
        });
        offset += buf.byteLength;
        setProgress(offset / args.file.size);
      }

      const done = await post<{ session: UploadSessionView; assetId: string; jobId: string | null }>(
        `/uploads/${session.id}/complete`,
      );
      setAssetId(done.assetId);

      if (args.waitUntilReady === false) {
        setPhase('ready');
        return { assetId: done.assetId, durationSec: 0 };
      }

      setPhase('processing');
      const ready = await waitForReady(done.assetId);
      setPhase('ready');
      return { assetId: ready.id, durationSec: ready.durationSec };
    } catch (e) {
      setPhase('error');
      throw e;
    }
  }, []);

  return { phase, progress, error, assetId, upload, reset, setError };
}

async function waitForReady(assetId: string): Promise<AssetStatusView> {
  const started = Date.now();
  while (Date.now() - started < POLL_TIMEOUT_MS) {
    const asset = await get<AssetStatusView>(`/uploads/assets/${assetId}`);
    if (asset.status === 'ready') return asset;
    if (asset.status === 'failed') throw new Error('پردازش فایل ناموفق بود');
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  throw new Error('پردازش فایل بیش از حد طول کشید');
}
