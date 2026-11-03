import { invariant } from '../shared/errors';

/** Public (or semi-public) images: avatars and book covers — not gated like audio. */
export enum ImageKind {
  AVATAR = 'avatar',
  BOOK_COVER = 'book_cover',
}

export interface ImageFileRequirements {
  formats: readonly string[];
  maxBytes: number;
  /** MIME types accepted alongside extension check */
  mimeTypes: readonly string[];
}

export const AVATAR_REQUIREMENTS: ImageFileRequirements = {
  formats: ['jpg', 'jpeg', 'png', 'webp'],
  maxBytes: 5 * 1024 ** 2,
  mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
};

export const BOOK_COVER_REQUIREMENTS: ImageFileRequirements = {
  formats: ['jpg', 'jpeg', 'png', 'webp'],
  maxBytes: 8 * 1024 ** 2,
  mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
};

export const imageExtension = (name: string): string =>
  (name.split('.').pop() ?? '').toLowerCase();

/** Pre-upload check on declared metadata. */
export function precheckImageUpload(
  file: { name: string; sizeBytes: number; mimeType?: string },
  req: ImageFileRequirements,
): string[] {
  const issues: string[] = [];
  const ext = imageExtension(file.name);
  if (!req.formats.includes(ext)) issues.push('unsupported_format');
  if (file.sizeBytes <= 0) issues.push('empty_file');
  if (file.sizeBytes > req.maxBytes) issues.push('file_too_large');
  if (file.mimeType && !req.mimeTypes.includes(file.mimeType)) issues.push('unsupported_mime');
  return issues;
}

export function assertImageUploadOk(
  file: { name: string; sizeBytes: number; mimeType?: string },
  req: ImageFileRequirements,
): void {
  const issues = precheckImageUpload(file, req);
  invariant(issues.length === 0, `image.${issues[0] ?? 'invalid'}`, `image rejected: ${issues.join(', ')}`, {
    issues,
    requirements: req,
  });
}
