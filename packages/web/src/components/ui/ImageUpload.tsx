'use client';

import { useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { AVATAR_REQUIREMENTS, BOOK_COVER_REQUIREMENTS, ImageKind } from '@nava/domain';
import { api, errorMessage } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { num } from '@/utils/format';

export interface ImageUploadResult {
  id: string;
  kind: ImageKind;
  url: string;
  contentType: string;
  sizeBytes: number;
  attached: boolean;
}

const reqOf = (kind: ImageKind) =>
  kind === ImageKind.AVATAR ? AVATAR_REQUIREMENTS : BOOK_COVER_REQUIREMENTS;

export function ImageUploadField({
  kind,
  contextId,
  disabled,
  label = 'انتخاب تصویر',
  onReady,
}: {
  kind: ImageKind;
  /** book id when uploading a cover to attach immediately */
  contextId?: string;
  disabled?: boolean;
  label?: string;
  onReady: (result: ImageUploadResult) => void | Promise<void>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const req = reqOf(kind);
  const accept = req.formats.map((x) => `.${x}`).join(',');

  const onPick = async (file: File) => {
    setError(null);
    setBusy(true);
    try {
      const body = new FormData();
      body.append('file', file);
      body.append('kind', kind);
      if (contextId) body.append('contextId', contextId);
      const { data } = await api.post<ImageUploadResult>('/media/images', body, {
        timeout: 60_000,
      });
      await onReady(data);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="t-caption text-ink-3">
        فرمت: {req.formats.join('، ')} · حداکثر {num(Math.round(req.maxBytes / 1024 / 1024))} مگابایت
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
      <Button
        type="button"
        size="S"
        variant="secondary"
        icon={ImagePlus}
        disabled={disabled || busy}
        loading={busy}
        onClick={() => fileRef.current?.click()}
      >
        {busy ? 'در حال آپلود…' : label}
      </Button>
      {error && <p className="t-caption text-unavailable">{error}</p>}
    </div>
  );
}
