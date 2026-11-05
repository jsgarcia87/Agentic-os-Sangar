import { Queue, Worker } from 'bullmq';
import { config } from '../config.js';
import { query } from '../db/client.js';
import { runWorkflow } from './executor.js';

const connection = { host: config.redis.host, port: config.redis.port };

export const executionQueue = new Queue('workflow-executions', { connection });

/**
 * Encola una ejecución y crea el registro correspondiente en la tabla `executions`.
 * @returns {Promise<string>} id de la ejecución creada
 */
export async function enqueueExecution(workflowId, triggerPayload) {
  const { rows } = await query(
    `INSERT INTO executions (workflow_id, status, trigger_payload)
     VALUES ($1, 'pending', $2) RETURNING id`,
    [workflowId, triggerPayload],
  );
  const executionId = rows[0].id;
  await executionQueue.add('run', { executionId, workflowId, triggerPayload });
  return executionId;
}

// El worker vive en el mismo proceso que la API por simplicidad en esta fase de
// scaffold. Cuando el volumen lo justifique, se puede mover a un proceso separado
// (`node src/worker.js`) sin cambiar esta lógica.
export const worker = new Worker(
  'workflow-executions',
  async (job) => {
    const { executionId, workflowId, triggerPayload } = job.data;

    await query(`UPDATE executions SET status = 'running', started_at = now() WHERE id = $1`, [
      executionId,
    ]);

    const { rows } = await query(`SELECT definition FROM workflows WHERE id = $1`, [workflowId]);
    if (rows.length === 0) throw new Error(`Workflow ${workflowId} no encontrado`);

    try {
      const result = await runWorkflow(rows[0].definition, triggerPayload);
      await query(
        `UPDATE executions SET status = 'success', result = $2, finished_at = now() WHERE id = $1`,
        [executionId, result],
      );
      return result;
    } catch (err) {
      await query(
        `UPDATE executions SET status = 'error', error = $2, result = $3, finished_at = now() WHERE id = $1`,
        [executionId, err.message, err.log ? { log: err.log } : null],
      );
      throw err;
    }
  },
  { connection },
);

// Sin Redis, BullMQ emite 'error' en bucle mientras reintenta: se registra (como mucho
// una vez cada 30 s para no inundar el log) en vez de tumbar el proceso.
let lastRedisLog = 0;
const logRedisError = (err) => {
  if (Date.now() - lastRedisLog < 30_000) return;
  lastRedisLog = Date.now();
  console.error('✗ Redis/BullMQ:', err.message || err.code);
};
executionQueue.on('error', logRedisError);
worker.on('error', logRedisError);

worker.on('failed', (job, err) => {
  console.error(`✗ Ejecución ${job?.data?.executionId} falló:`, err.message);
});
