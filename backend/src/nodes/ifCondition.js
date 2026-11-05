const OPERATORS = {
  equals: (a, b) => a === b,
  not_equals: (a, b) => a !== b,
  contains: (a, b) => String(a ?? '').includes(String(b)),
  ends_with: (a, b) => String(a ?? '').endsWith(String(b)),
  starts_with: (a, b) => String(a ?? '').startsWith(String(b)),
  greater_than: (a, b) => Number(a) > Number(b),
  less_than: (a, b) => Number(a) < Number(b),
};

export default {
  type: 'ifCondition',
  category: 'logic',
  label: 'Condición IF',
  defaultData: {
    field: 'email',
    operator: 'ends_with',
    value: '@empresa.com',
  },
  /**
   * Devuelve un booleano. El motor de ejecución usa ese valor ('true'/'false')
   * para decidir qué edge seguir (comparando con `edge.sourceHandle`).
   * @param {{field: string, operator: keyof OPERATORS, value: any}} params
   * @param {any} input
   */
  async execute(params, input) {
    const fn = OPERATORS[params.operator];
    if (!fn) throw new Error(`Operador desconocido: ${params.operator}`);
    const fieldValue = input?.[params.field];
    return fn(fieldValue, params.value);
  },
};
