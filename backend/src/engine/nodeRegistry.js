import webhookTrigger from '../nodes/webhookTrigger.js';
import httpRequest from '../nodes/httpRequest.js';
import ifCondition from '../nodes/ifCondition.js';
import notionAction from '../nodes/notionAction.js';
import slackAction from '../nodes/slackAction.js';

// Añadir un nodo nuevo = crear el archivo en ../nodes/ + registrarlo aquí.
// No hace falta tocar el motor de ejecución (executor.js).
const modules = [webhookTrigger, httpRequest, ifCondition, notionAction, slackAction];

export const nodeRegistry = Object.fromEntries(modules.map((m) => [m.type, m]));

export function getNodeDefinition(type) {
  const def = nodeRegistry[type];
  if (!def) throw new Error(`Tipo de nodo desconocido: ${type}`);
  return def;
}

// Lista "pública" para exponer en un futuro endpoint GET /api/node-types
export function listNodeTypes() {
  return modules.map(({ type, category, label, defaultData }) => ({
    type,
    category,
    label,
    defaultData,
  }));
}
