'use client';

import { useRef } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { AUDITION_REQUIREMENTS } from '@nava/domain';
import { errorMessage } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Progress } from '@/components/ui/Progress';
import {
  useChunkedUpload,
  type ChunkedUploadResult,
  type UploadPurpose,
} from '@/hooks/useChunkedUpload';
import { num, percent } from '@/utils/format';

const DEFAULT_ACCEPT = AUDITION_REQUIREMENTS.formats.map((x) => `.${x}`).join(',');

export function AudioUploadField({
  purpose,
  contextId,
  accept = DEFAULT_ACCEPT,
  formatsHint = AUDITION_REQUIREMENTS.formats.join('، '),
  maxMbHint = Math.round(AUDITION_REQUIREMENTS.maxBytes / 1024 / 1024),
  disabled,
  label = 'انتخاب فایل صوتی',
  onReady,
}: {
  purpose: UploadPurpose;
  contextId?: string;
  accept?: string;
  formatsHint?: string;
  maxMbHint?: number;
  disabled?: boolean;
  label?: string;
  onReady: (result: ChunkedUploadResult) => void | Promise<void>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { phase, progress, upload, reset, setError, error } = useChunkedUpload();
  const busy = phase === 'uploading' || phase === 'processing';

  const onPick = async (file: File) => {
    try {
      const result = await upload({ purpose, file, contextId, waitUntilReady: true });
      await onReady(result);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="t-caption text-ink-3">
        فرمت: {formatsHint} · حداکثر {num(maxMbHint)} مگابایت
      </p>
      <input
        ref={fileRef}
        type="file"
        accept={accept}
        className="hidden"
        disabled={disabled || busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void onPick(f);
        }}
      />
      {phase === 'uploading' ? (
        <div className="flex flex-col gap-2">
          <span className="flex items-center gap-2 t-body text-ink-2">
            <Loader2 size={18} className="animate-spin" />
            در حال آپلود… {percent(Math.round(progress * 100))}
          </span>
          <Progress value={progress} />
        </div>
      ) : phase === 'processing' ? (
        <span className="flex items-center gap-2 t-body text-ink-2">
          <Loader2 size={18} className="animate-spin" />
          پردازش فایل در سرور…
        </span>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            icon={Upload}
            size="S"
            disabled={disabled || busy}
            onClick={() => fileRef.current?.click()}
          >
            {label}
          </Button>
          {phase === 'ready' && (
            <Button size="S" variant="ghost" onClick={reset}>
              آپلود دوباره
            </Button>
          )}
        </div>
      )}
      {error && <p className="t-caption text-unavailable">{error}</p>}
      {phase === 'ready' && !error && (
        <p className="t-caption text-published">فایل آماده است و می‌توانید ادامه دهید.</p>
      )}
    </div>
  );
}
