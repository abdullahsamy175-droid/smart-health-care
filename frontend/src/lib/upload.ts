import { getSession, refreshSession } from '../auth/session';

/** What the server sends back for a stored file. */
export interface UploadedFile {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: 'labs' | 'documents';
  createdAt: string;
  downloadUrl: string;
}

/** The file types and size the server accepts (backend/src/http/files.ts, MAX_UPLOAD_MB). */
export const UPLOAD_TYPES = ['application/pdf', 'image/png', 'image/jpeg'] as const;
export const UPLOAD_ACCEPT = '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg';
export const MAX_UPLOAD_MB = 10;

export type UploadProblem = 'fileType' | 'fileSize';

export function uploadProblem(file: File): UploadProblem | undefined {
  if (!(UPLOAD_TYPES as readonly string[]).includes(file.type)) return 'fileType';
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return 'fileSize';
  return undefined;
}

/** A failed upload; `message` is the server's, in plain words, when it sent one. */
export class UploadError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Stores a file in a patient's record. The server checks the bytes are really a PDF, PNG or
 * JPEG and that the caller may add to that part of the record; the file is then referenced
 * from a lab report (category labs) or listed under the patient's documents.
 */
export async function uploadRecordFile(patientId: string, category: 'labs' | 'documents', file: File): Promise<UploadedFile> {
  const url = `/api/files?${new URLSearchParams({ patientId, category })}`;
  const send = () =>
    fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        authorization: `Bearer ${getSession()?.accessToken ?? ''}`,
        'content-type': file.type,
        'x-file-name': encodeURIComponent(file.name),
      },
      body: file,
    });
  let response: Response;
  try {
    response = await send();
    if (response.status === 401) {
      const refreshed = await refreshSession();
      if (refreshed.ok) response = await send();
    }
  } catch {
    throw new UploadError('NETWORK', '');
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    throw new UploadError(body?.error?.code ?? `HTTP_${response.status}`, body?.error?.message ?? '');
  }
  return (await response.json()) as UploadedFile;
}
