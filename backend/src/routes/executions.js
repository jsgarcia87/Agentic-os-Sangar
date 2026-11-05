import { Router } from 'express';
import { query } from '../db/client.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const executionsRouter = Router();

// GET /api/executions/:id — estado y resultado de una ejecución
executionsRouter.get('/:id', asyncHandler(async (req, res) => {
  const { rows } = await query(`SELECT * FROM executions WHERE id = $1`, [req.params.id]);
  if (rows.length === 0) return res.status(404).json({ error: 'Ejecución no encontrada' });
  res.json(rows[0]);
}));

// GET /api/executions?workflowId=... — historial de un workflow
executionsRouter.get('/', asyncHandler(async (req, res) => {
  const { workflowId } = req.query;
  const { rows } = await query(
    `SELECT id, status, started_at, finished_at, error FROM executions
     WHERE workflow_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [workflowId],
  );
  res.json(rows);
}));
