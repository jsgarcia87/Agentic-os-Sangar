import { Router } from 'express';
import { query } from '../db/client.js';
import { listNodeTypes } from '../engine/nodeRegistry.js';
import { enqueueExecution } from '../engine/queue.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const workflowsRouter = Router();

// GET /api/workflows — listar
workflowsRouter.get('/', asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT id, name, active, created_at, updated_at FROM workflows ORDER BY updated_at DESC`,
  );
  res.json(rows);
}));

// GET /api/workflows/:id — obtener uno con su definición completa
workflowsRouter.get('/:id', asyncHandler(async (req, res) => {
  const { rows } = await query(`SELECT * FROM workflows WHERE id = $1`, [req.params.id]);
  if (rows.length === 0) return res.status(404).json({ error: 'Workflow no encontrado' });
  res.json(rows[0]);
}));

// POST /api/workflows — crear
workflowsRouter.post('/', asyncHandler(async (req, res) => {
  const { name, definition } = req.body;
  const { rows } = await query(
    `INSERT INTO workflows (name, definition) VALUES ($1, $2) RETURNING *`,
    [name || 'Workflow sin título', definition || { nodes: [], edges: [] }],
  );
  res.status(201).json(rows[0]);
}));

// PUT /api/workflows/:id — actualizar nombre / definición / estado activo
workflowsRouter.put('/:id', asyncHandler(async (req, res) => {
  const { name, definition, active } = req.body;
  const { rows } = await query(
    `UPDATE workflows SET
       name = COALESCE($2, name),
       definition = COALESCE($3, definition),
       active = COALESCE($4, active),
       updated_at = now()
     WHERE id = $1 RETURNING *`,
    [req.params.id, name, definition, active],
  );
  if (rows.length === 0) return res.status(404).json({ error: 'Workflow no encontrado' });
  res.json(rows[0]);
}));

// DELETE /api/workflows/:id
workflowsRouter.delete('/:id', asyncHandler(async (req, res) => {
  await query(`DELETE FROM workflows WHERE id = $1`, [req.params.id]);
  res.status(204).end();
}));

// POST /api/workflows/:id/execute — disparo manual (botón "Ejecutar" del editor)
workflowsRouter.post('/:id/execute', asyncHandler(async (req, res) => {
  const executionId = await enqueueExecution(req.params.id, req.body?.payload || {});
  res.status(202).json({ executionId });
}));

// GET /api/workflows/meta/node-types — paleta de nodos disponibles
workflowsRouter.get('/meta/node-types', (req, res) => {
  res.json(listNodeTypes());
});
