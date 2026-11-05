export default {
  type: 'httpRequest',
  category: 'action',
  label: 'Petición HTTP',
  defaultData: {
    method: 'GET',
    url: 'https://api.ejemplo.com',
    headers: {},
    body: null,
  },
  /**
   * @param {{method: string, url: string, headers?: object, body?: any}} params
   * @param {any} input   salida del nodo anterior, disponible como contexto
   */
  async execute(params, input) {
    const res = await fetch(params.url, {
      method: params.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(params.headers || {}) },
      body: params.body ? JSON.stringify(params.body) : undefined,
    });

    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : await res.text();

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${typeof data === 'string' ? data : JSON.stringify(data)}`);
    }

    return data;
  },
};
