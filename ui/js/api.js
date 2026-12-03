// Thin fetch wrapper around the manager's JSON API. Same origin, so the browser attaches the
// panel's cached Basic-auth credentials automatically.
export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function request(method, path, { instance, body } = {}) {
  const url = new URL(path, location.origin);
  if (instance) url.searchParams.set('instance', instance);
  const init = { method, headers: {} };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(url, init);
  if (res.status === 401) {          // credentials expired: reload so the browser prompts again
    location.reload();
    throw new ApiError('unauthorized', 401);
  }
  const text = await res.text();
  if (!res.ok) throw new ApiError(text.trim() || res.statusText, res.status);
  try { return text ? JSON.parse(text) : null; } catch { return text; }
}

export const api = {
  get: (path, opts) => request('GET', path, opts),
  post: (path, body, opts) => request('POST', path, { ...opts, body: body ?? {} }),
  put: (path, body, opts) => request('PUT', path, { ...opts, body: body ?? {} }),
  del: (path, opts) => request('DELETE', path, opts),
};

// multipart upload with progress (fetch cannot report upload progress). onProgress gets 0..100.
export function upload(path, formData, { instance, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, location.origin);
    if (instance) url.searchParams.set('instance', instance);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.upload.onprogress = (e) => { if (onProgress && e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onerror = () => reject(new ApiError('network error', 0));
    xhr.onload = () => {
      if (xhr.status === 401) { location.reload(); return reject(new ApiError('unauthorized', 401)); }
      if (xhr.status < 200 || xhr.status >= 300) return reject(new ApiError(xhr.responseText.trim() || xhr.statusText, xhr.status));
      try { resolve(xhr.responseText ? JSON.parse(xhr.responseText) : null); } catch { resolve(xhr.responseText); }
    };
    xhr.send(formData);
  });
}

export function wsUrl(path, instance) {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const q = instance ? `?instance=${encodeURIComponent(instance)}` : '';
  return `${proto}//${location.host}${path}${q}`;
}
