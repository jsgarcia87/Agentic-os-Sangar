import { config } from '../config.js';

export default {
  type: 'notionAction',
  category: 'data',
  label: 'Notion · Crear página',
  defaultData: {
    databaseId: '',
    properties: {},
  },
  /**
   * @param {{databaseId: string, properties: object}} params
   * @param {any} input
   */
  async execute(params, input) {
    if (!config.integrations.notionToken) {
      // Modo mock: sin NOTION_TOKEN configurado, simula la respuesta para poder
      // probar el flujo completo sin credenciales reales.
      return {
        mock: true,
        message: 'NOTION_TOKEN no configurado — respuesta simulada',
        wouldCreate: { databaseId: params.databaseId, properties: params.properties, input },
      };
    }

    // TODO: integración real. Ejemplo con @notionhq/client:
    //
    // import { Client } from '@notionhq/client';
    // const notion = new Client({ auth: config.integrations.notionToken });
    // return notion.pages.create({
    //   parent: { database_id: params.databaseId },
    //   properties: params.properties,
    // });

    throw new Error('Integración real de Notion pendiente de implementar');
  },
};
