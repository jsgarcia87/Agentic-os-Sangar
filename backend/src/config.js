import 'dotenv/config';
import { fileURLToPath } from 'node:url';

export const config = {
  port: process.env.PORT || 3001,
  // Raíz del Agentic OS (CLAUDE.md, .claude/agents, data/). Por defecto, la raíz del repo.
  agenticOsRoot: process.env.AGENTIC_OS_ROOT || fileURLToPath(new URL('../../', import.meta.url)),
  databaseUrl: process.env.DATABASE_URL || 'postgres://workflow:workflow@localhost:5432/workflow_automation',
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: Number(process.env.REDIS_PORT || 6379),
  },
  integrations: {
    notionToken: process.env.NOTION_TOKEN || null,
    slackWebhookUrl: process.env.SLACK_WEBHOOK_URL || null,
  },
};
