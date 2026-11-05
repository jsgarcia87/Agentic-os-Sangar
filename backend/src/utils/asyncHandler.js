// Express 4 no captura los rechazos de los handlers async: sin esto, una consulta
// fallida (p. ej. Postgres parado) tumba el proceso entero, panel incluido.
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
