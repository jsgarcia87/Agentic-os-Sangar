const BASE = '/api';

async function handle(res) {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Error ${res.status}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  listWorkflows: () => fetch(`${BASE}/workflows`).then(handle),
  getWorkflow: (id) => fetch(`${BASE}/workflows/${id}`).then(handle),
  createWorkflow: (data) =>
    fetch(`${BASE}/workflows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handle),
  updateWorkflow: (id, data) =>
    fetch(`${BASE}/workflows/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handle),
  executeWorkflow: (id, payload = {}) =>
    fetch(`${BASE}/workflows/${id}/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload }),
    }).then(handle),
  getNodeTypes: () => fetch(`${BASE}/workflows/meta/node-types`).then(handle),
  getExecution: (id) => fetch(`/api/executions/${id}`).then(handle),
  getOsState: () => fetch(`${BASE}/os/state`).then(handle),
  startMission: (data) =>
    fetch(`${BASE}/os/missions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handle),
  startWork: (data) =>
    fetch(`${BASE}/os/work`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handle),
  getWorkDiff: (id) => fetch(`${BASE}/os/work/${id}/diff`).then(handle),
  keepWork: (id, doneSteps = []) =>
    fetch(`${BASE}/os/work/${id}/keep`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doneSteps }),
    }).then(handle),
  // Con force=false, si alguien tocó esos archivos después, responde 409 con { error, touched }.
  undoWork: async (id, force = false) => {
    const res = await fetch(`${BASE}/os/work/${id}/undo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(body.error || `Error ${res.status}`), { touched: body.touched });
    return body;
  },
  detectAreas: (project) => fetch(`${BASE}/os/areas/${project}/detect`, { method: 'POST' }).then(handle),
  saveAreas: (project, areas) =>
    fetch(`${BASE}/os/areas/${project}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ areas }),
    }).then(handle),
  getRepoCandidates: () => fetch(`${BASE}/os/registry/candidates`).then(handle),
  createProject: (data) =>
    fetch(`${BASE}/os/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handle),
  createAgent: (data) =>
    fetch(`${BASE}/os/agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handle),
  getBudget: () => fetch(`${BASE}/os/budget`).then(handle),
  saveBudget: (data) =>
    fetch(`${BASE}/os/budget`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(handle),
  getUsage: (days = 14) => fetch(`${BASE}/os/usage?days=${days}`).then(handle),
  getMissionReport: async (id) => {
    const res = await fetch(`${BASE}/os/missions/${id}/report`);
    if (!res.ok) await handle(res);
    return res.text();
  },
};
