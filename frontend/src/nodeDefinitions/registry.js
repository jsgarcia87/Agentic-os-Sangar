// Copia manual de backend/src/engine/nodeRegistry.js — ver CLAUDE.md, "Próximos
// pasos": esto debería servirse desde GET /api/workflows/meta/node-types en vez
// de mantenerse duplicado a mano.

// IMPORTANTE: Tailwind escanea el código en busca de nombres de clase LITERALES
// para decidir qué CSS generar. Una interpolación como `bg-${color}` no funciona
// porque el escáner nunca ve la cadena completa "bg-trigger" en el código fuente.
// Por eso aquí se guardan las clases ya completas, no fragmentos a concatenar.
export const CATEGORY_STYLES = {
  trigger: {
    icon: '⚡',
    label: 'Disparador',
    strip: 'bg-trigger',
    iconBg: 'bg-trigger/[.13]',
    iconText: 'text-trigger',
    dot: 'bg-trigger',
  },
  logic: {
    icon: '◆',
    label: 'Lógica',
    strip: 'bg-logic',
    iconBg: 'bg-logic/[.13]',
    iconText: 'text-logic',
    dot: 'bg-logic',
  },
  action: {
    icon: '▶',
    label: 'Acción',
    strip: 'bg-action',
    iconBg: 'bg-action/[.13]',
    iconText: 'text-action',
    dot: 'bg-action',
  },
  data: {
    icon: '▣',
    label: 'Datos',
    strip: 'bg-data',
    iconBg: 'bg-data/[.13]',
    iconText: 'text-data',
    dot: 'bg-data',
  },
};

export const NODE_PALETTE = [
  {
    type: 'webhookTrigger',
    category: 'trigger',
    label: 'Webhook',
    defaultData: { method: 'POST', path: '/webhook/leads', auth: 'Ninguna' },
  },
  {
    type: 'httpRequest',
    category: 'action',
    label: 'Petición HTTP',
    defaultData: { method: 'GET', url: 'https://api.ejemplo.com' },
  },
  {
    type: 'ifCondition',
    category: 'logic',
    label: 'Condición IF',
    defaultData: { field: 'email', operator: 'ends_with', value: '@empresa.com' },
  },
  {
    type: 'notionAction',
    category: 'data',
    label: 'Notion · Crear página',
    defaultData: { databaseId: '', properties: {} },
  },
  {
    type: 'slackAction',
    category: 'action',
    label: 'Slack · Notificar',
    defaultData: { channel: '#leads-nuevos', message: 'Nuevo evento: {{input}}' },
  },
];
