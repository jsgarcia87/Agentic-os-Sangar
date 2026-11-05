// Los nodos "trigger" no se ejecutan dentro del recorrido del grafo — son el punto
// de entrada. Este módulo existe sobre todo para aparecer en el registro (paleta del
// frontend) y para documentar qué forma tiene su `data`/payload.

export default {
  type: 'webhookTrigger',
  category: 'trigger',
  label: 'Webhook',
  defaultData: {
    method: 'POST',
    path: '/webhook/leads',
    auth: 'Ninguna',
  },
  // Un trigger no "ejecuta" nada — simplemente pasa el payload recibido como input
  // del siguiente nodo. Se deja aquí por consistencia con el resto de nodos.
  async execute(params, input) {
    return input;
  },
};
