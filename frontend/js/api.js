/** Thin fetch wrapper around the backend. */
const Api = {
  async get(path, params = {}) {
    const query = new URLSearchParams(params).toString();
    const response = await fetch(`/api/${path}${query ? `?${query}` : ''}`);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
    return body;
  },
};
