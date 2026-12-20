import { getSession, refreshSession } from '../auth/session';

/**
 * Downloads a record file. File URLs need the same Authorization header as the API, so the file
 * is fetched here and handed to the browser as a local object URL (never a link with a token).
 */
export async function downloadFile(url: string, fileName: string): Promise<void> {
  const send = () => fetch(url, { headers: { authorization: `Bearer ${getSession()?.accessToken ?? ''}` }, credentials: 'same-origin' });
  let response = await send();
  if (response.status === 401) {
    const refreshed = await refreshSession();
    if (refreshed.ok) response = await send();
  }
  if (!response.ok) throw new Error(`Download failed (${response.status})`);
  const objectUrl = URL.createObjectURL(await response.blob());
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}

/** "1.2 MB" style, in the reader's language. */
export function formatSize(bytes: number, language: string): string {
  const units = ['byte', 'kilobyte', 'megabyte'] as const;
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return new Intl.NumberFormat(language, { style: 'unit', unit: units[unit], unitDisplay: 'short', maximumFractionDigits: unit ? 1 : 0 }).format(value);
}
