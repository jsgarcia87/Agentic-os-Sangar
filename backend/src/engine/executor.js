import { getNodeDefinition } from './nodeRegistry.js';

/**
 * Ejecuta un workflow completo a partir de su definición JSON.
 *
 * definition = {
 *   nodes: [{ id, type, data, position }],
 *   edges: [{ id, source, sourceHandle, target }]
 * }
 *
 * Empieza por los nodos de categoría "trigger" (normalmente uno solo) y recorre
 * el grafo en anchura, pasando la salida de cada nodo como entrada del siguiente.
 * Para nodos de tipo "ifCondition", solo sigue la edge cuyo `sourceHandle`
 * ('true' | 'false') coincide con el resultado booleano devuelto por el nodo.
 *
 * @param {{nodes: any[], edges: any[]}} definition
 * @param {any} triggerPayload  datos recibidos por el trigger (p.ej. body del webhook)
 * @returns {Promise<{outputs: Record<string, any>, log: any[]}>}
 */
export async function runWorkflow(definition, triggerPayload = {}) {
  const { nodes = [], edges = [] } = definition;
  const nodeMap = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const outputs = {};
  const executed = new Set();
  const log = [];

  const triggerNodes = nodes.filter((n) => getNodeDefinition(n.type).category === 'trigger');
  if (triggerNodes.length === 0) {
    throw new Error('El workflow no tiene ningún nodo disparador (trigger)');
  }

  const queue = triggerNodes.map((n) => ({ nodeId: n.id, input: triggerPayload }));

  while (queue.length > 0) {
    const { nodeId, input } = queue.shift();
    if (executed.has(nodeId)) continue;

    const node = nodeMap[nodeId];
    const def = getNodeDefinition(node.type);

    let output;
    try {
      output = await def.execute(node.data || {}, input);
    } catch (err) {
      log.push({ nodeId, type: node.type, status: 'error', error: err.message });
      throw Object.assign(new Error(`Nodo "${node.type}" (${nodeId}) falló: ${err.message}`), {
        log,
      });
    }

    executed.add(nodeId);
    outputs[nodeId] = output;
    log.push({ nodeId, type: node.type, status: 'success', output });

    const outgoing = edges.filter((e) => e.source === nodeId);
    for (const edge of outgoing) {
      if (def.type === 'ifCondition') {
        const branch = output ? 'true' : 'false';
        if (edge.sourceHandle && edge.sourceHandle !== branch) continue;
      }
      queue.push({ nodeId: edge.target, input: output });
    }
  }

  return { outputs, log };
}
