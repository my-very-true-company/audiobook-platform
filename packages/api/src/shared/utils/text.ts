import { DomainError } from '@nava/domain';

/** Normalizes Persian/Arabic variants so search matches regardless of keyboard. */
export const normalizeSearch = (s: string): string =>
  s
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ً-ْٰ]/g, '')
    .replace(/[‌‏‎]/g, ' ')
    .replace(/ۀ/g, 'ه')
    .replace(/ة/g, 'ه')
    .replace(/[أإآ]/g, 'ا')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

export const notFound = (what: string) =>
  new DomainError('NOT_FOUND', `${what}.not_found`, `${what} not found`);

/** Loads an entity or throws a NOT_FOUND domain error. */
export async function must<T>(promise: Promise<T | null>, what: string): Promise<T> {
  const value = await promise;
  if (!value) throw notFound(what);
  return value;
}
