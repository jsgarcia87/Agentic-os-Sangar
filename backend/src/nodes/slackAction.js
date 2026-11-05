import { config } from '../config.js';

export default {
  type: 'slackAction',
  category: 'action',
  label: 'Slack · Notificar',
  defaultData: {
    channel: '#leads-nuevos',
    message: 'Nuevo evento: {{input}}',
  },
  /**
   * Usa un Incoming Webhook de Slack si SLACK_WEBHOOK_URL está configurado.
   * @param {{channel: string, message: string}} params
   * @param {any} input
   */
  async execute(params, input) {
    const text = params.message.replace('{{input}}', JSON.stringify(input));

    if (!config.integrations.slackWebhookUrl) {
      return { mock: true, message: 'SLACK_WEBHOOK_URL no configurado — respuesta simulada', text };
    }

    const res = await fetch(config.integrations.slackWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });

    if (!res.ok) throw new Error(`Slack respondió ${res.status}`);
    return { sent: true, text };
  },
};
