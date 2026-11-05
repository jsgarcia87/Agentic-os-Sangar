import crypto from 'crypto';
import pg from 'pg';
import mysql from 'mysql2/promise';
import { config } from '../config.js';

// Detectar automáticamente si se usa MySQL o PostgreSQL
export const isMysql =
  config.databaseUrl.startsWith('mysql://') || process.env.DB_CLIENT === 'mysql';

let pgPool = null;
let mysqlPool = null;

if (isMysql) {
  mysqlPool = mysql.createPool(config.databaseUrl);
} else {
  pgPool = new pg.Pool({ connectionString: config.databaseUrl });
  // Sin listener, un cliente inactivo que pierde la conexión emite 'error' y tumba el proceso.
  pgPool.on('error', (err) => console.error('✗ Postgres (cliente inactivo):', err.message));
}

export const pool = isMysql ? mysqlPool : pgPool;

/**
 * Convierte marcadores $1, $2, $3... al formato posicional ? de MySQL,
 * reordenando los parámetros exactamente como aparezcan en la consulta.
 */
function convertPgToMysql(text, params = []) {
  const orderedParams = [];
  const mysqlText = text.replace(/\$(\d+)/g, (_, num) => {
    const idx = parseInt(num, 10) - 1;
    const val = params[idx];
    orderedParams.push(
      typeof val === 'object' && val !== null && !(val instanceof Date)
        ? JSON.stringify(val)
        : val,
    );
    return '?';
  });
  return { mysqlText, orderedParams };
}

/**
 * Cliente unificado que ejecuta consultas en PostgreSQL nativo o adapta
 * sintaxis automáticamente para MySQL 8.0+ / MariaDB.
 */
export async function query(text, params = []) {
  if (!isMysql) {
    return pgPool.query(text, params);
  }

  // ADAPTACIÓN AUTOMÁTICA A MYSQL 8.0+ / MARIADB
  const { mysqlText, orderedParams } = convertPgToMysql(text, params);
  const upper = mysqlText.trim().toUpperCase();

  // 1. Crear nuevo workflow (INSERT INTO workflows ... RETURNING *)
  if (upper.startsWith('INSERT INTO WORKFLOWS') && upper.includes('RETURNING')) {
    const id = crypto.randomUUID();
    const name = params[0] || 'Workflow sin título';
    const definition = typeof params[1] === 'object' && params[1] !== null ? JSON.stringify(params[1]) : (params[1] || '{"nodes":[],"edges":[]}');

    await mysqlPool.execute(
      `INSERT INTO workflows (id, name, definition, active, created_at, updated_at)
       VALUES (?, ?, ?, false, NOW(), NOW())`,
      [id, name, definition],
    );

    const [rows] = await mysqlPool.execute('SELECT * FROM workflows WHERE id = ?', [id]);
    return { rows };
  }

  // 2. Encolar ejecución (INSERT INTO executions ... RETURNING id)
  if (upper.startsWith('INSERT INTO EXECUTIONS') && upper.includes('RETURNING')) {
    const id = crypto.randomUUID();
    const workflowId = params[0];
    const triggerPayload = typeof params[1] === 'object' && params[1] !== null ? JSON.stringify(params[1]) : (params[1] || '{}');

    await mysqlPool.execute(
      `INSERT INTO executions (id, workflow_id, status, trigger_payload, created_at)
       VALUES (?, ?, 'pending', ?, NOW())`,
      [id, workflowId, triggerPayload],
    );

    return { rows: [{ id }] };
  }

  // 3. Actualizar workflow (UPDATE workflows ... RETURNING *)
  if (upper.startsWith('UPDATE WORKFLOWS') && upper.includes('RETURNING')) {
    const cleanUpdateText = mysqlText.replace(/RETURNING\s+\*/i, '').trim();
    await mysqlPool.execute(cleanUpdateText, orderedParams);

    // El parámetro ID en PUT /api/workflows/:id es req.params.id (params[0])
    const id = params[0];
    const [rows] = await mysqlPool.execute('SELECT * FROM workflows WHERE id = ?', [id]);
    return { rows };
  }

  // 4. Consultas estándar (SELECT, DELETE, UPDATE sin returning)
  const [rows] = await mysqlPool.execute(mysqlText, orderedParams);
  return { rows: Array.isArray(rows) ? rows : [] };
}
