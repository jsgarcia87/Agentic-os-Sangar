import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { workflowsRouter } from './routes/workflows.js';
import { executionsRouter } from './routes/executions.js';
import { webhooksRouter } from './routes/webhooks.js';
import { osRouter } from './routes/os.js';
import './engine/queue.js'; // arranca el worker de BullMQ junto con la API

const app = express();

app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => res.json({ ok: true }));

app.use('/api/workflows', workflowsRouter);
app.use('/api/executions', executionsRouter);
app.use('/webhooks', webhooksRouter);
app.use('/api/os', osRouter);

// Manejador final: los handlers async llegan aquí vía asyncHandler (utils/asyncHandler.js).
app.use((err, req, res, next) => {
  console.error(`✗ ${req.method} ${req.originalUrl}:`, err.message || err.code || err);
  // Si la respuesta ya empezó a enviarse, Express corta la conexión por nosotros.
  if (res.headersSent) return next(err);

  const unreachable = ['ECONNREFUSED', 'ENOTFOUND'].includes(err.code) || err.errors?.[0]?.code === 'ECONNREFUSED';
  if (unreachable) {
    return res.status(503).json({ error: 'Base de datos no disponible (¿está levantado docker-compose?)' });
  }
  const status = err.status || 500;
  res.status(status).json({ error: status < 500 ? 'Petición no válida' : 'Error interno del servidor' });
});

app.listen(config.port, () => {
  console.log(`✓ Backend escuchando en http://localhost:${config.port}`);
});
