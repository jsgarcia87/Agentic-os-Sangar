import { Router } from 'express';
import { query } from '../db/client.js';
import { enqueueExecution } from '../engine/queue.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const webhooksRouter = Router();

// POST /webhooks/:workflowId — endpoint público que dispara la ejecución de un
// workflow activo. La URL real a usar en integraciones externas es esta, no la
// definida dentro del nodo webhookTrigger (esa es solo metadata visual).
webhooksRouter.post('/:workflowId', asyncHandler(async (req, res) => {
  const { rows } = await query(`SELECT active FROM workflows WHERE id = $1`, [req.params.workflowId]);

  if (rows.length === 0) return res.status(404).json({ error: 'Workflow no encontrado' });
  if (!rows[0].active) {
    return res.status(409).json({ error: 'El workflow existe pero no está activo' });
  }

  const executionId = await enqueueExecution(req.params.workflowId, req.body);
  res.status(202).json({ executionId });
}));
