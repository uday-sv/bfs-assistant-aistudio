export interface BufferedUploadFile {
  name: string;
  type: string;
  size: number;
  buffer: ArrayBuffer;
}

export const MAX_CLIENT_UPLOAD_BYTES = 5 * 1024 * 1024;

export class ApiClientError extends Error {
  readonly kind: 'network' | 'timeout' | 'http' | 'warmup';
  readonly status?: number;
  readonly code?: string;

  constructor(
    kind: ApiClientError['kind'],
    message: string,
    options?: { status?: number; code?: string },
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.kind = kind;
    this.status = options?.status;
    this.code = options?.code;
  }
}

function isTransientNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === 'AbortError') return false;
  if (err.name === 'TypeError') return true;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('network request failed') ||
    msg.includes('fetch failed')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export interface ApiFetchOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: BodyInit | null;
  /** Number of retries on transient network drops or 502/503/504 warmup responses */
  retries?: number;
  /** Per-attempt timeout in ms */
  timeoutMs?: number;
}

export async function apiFetch(
  url: string,
  options: ApiFetchOptions = {},
): Promise<Response> {
  const {
    method = 'GET',
    headers,
    body,
    retries = method === 'GET' ? 2 : 1,
    timeoutMs = 45_000,
  } = options;

  const delays = [600, 1400, 2500];
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method,
        headers,
        body,
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
      });

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const isWarmupGateway =
        response.status === 502 ||
        response.status === 503 ||
        response.status === 504 ||
        (!response.ok && contentType.includes('text/html'));

      if (isWarmupGateway && attempt < retries) {
        await sleep(delays[attempt] ?? 1500);
        continue;
      }

      if (isWarmupGateway) {
        throw new ApiClientError(
          'warmup',
          'The server is momentarily restarting. Wait a couple of seconds and tap Retry.',
          { status: response.status },
        );
      }

      return response;
    } catch (err) {
      if (err instanceof ApiClientError) {
        throw err;
      }
      lastError = err;

      if (err instanceof Error && err.name === 'AbortError') {
        throw new ApiClientError(
          'timeout',
          'That request took too long to finish. Please check your connection and try again.',
        );
      }

      if (isTransientNetworkError(err) && attempt < retries) {
        await sleep(delays[attempt] ?? 1500);
        continue;
      }

      break;
    } finally {
      window.clearTimeout(timer);
    }
  }

  if (isTransientNetworkError(lastError)) {
    throw new ApiClientError(
      'network',
      'Could not reach the server. Please check your internet connection or wait a moment and tap Retry.',
    );
  }

  throw lastError instanceof Error
    ? lastError
    : new ApiClientError('network', 'Could not connect to the server. Please try again.');
}

export function formatClientError(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) {
    return err.message;
  }
  if (err instanceof Error) {
    if (isTransientNetworkError(err)) {
      return 'Could not reach the server. Please check your connection and tap Retry.';
    }
    return err.message || fallback;
  }
  return fallback;
}

/**
 * Snapshot a File from <input type="file"> or drag-and-drop into an in-memory ArrayBuffer
 * immediately so Android Chrome / mobile WebView content:// URIs never fail with
 * net::ERR_UPLOAD_FILE_CHANGED ("Failed to fetch") on initial upload or password retry.
 */
export async function readFileToMemory(file: File): Promise<BufferedUploadFile> {
  if (file.size === 0) {
    throw new Error('The selected file is empty.');
  }
  if (file.size > MAX_CLIENT_UPLOAD_BYTES) {
    throw new Error('Statement file exceeds the 5 MB limit.');
  }

  let buffer: ArrayBuffer;
  try {
    if (typeof file.arrayBuffer === 'function') {
      buffer = await file.arrayBuffer();
    } else {
      buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (reader.result instanceof ArrayBuffer) {
            resolve(reader.result);
          } else {
            reject(new Error('Could not read the selected file from your device.'));
          }
        };
        reader.onerror = () =>
          reject(new Error('Could not read the selected file from your device.'));
        reader.readAsArrayBuffer(file);
      });
    }
  } catch {
    throw new Error(
      'Could not read that file from your device storage. Try saving it to Downloads and selecting it again.',
    );
  }

  return {
    name: file.name || 'statement',
    type: file.type || 'application/octet-stream',
    size: buffer.byteLength,
    buffer,
  };
}
