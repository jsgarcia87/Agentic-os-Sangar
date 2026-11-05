#!/usr/bin/env node
// Alta de proyectos y agentes desde la terminal o desde /new-project y /new-agent.
// Usa el mismo registro que el panel (backend/src/os/registry.js); no necesita el backend arrancado.
//   node scripts/os-new.mjs candidates
//   node scripts/os-new.mjs project '{"name":"Habitmon","path":"~/Github/habitmon","agent":"dev"}'
//   node scripts/os-new.mjs agent '{"name":"designer","role":"…","triggers":"…","projects":["taskoria"],"model":"sonnet"}'
const registry = await import(new URL('../backend/src/os/registry.js', import.meta.url).href);

const [kind, json] = process.argv.slice(2);
try {
  const data = json ? JSON.parse(json) : {};
  const result =
    kind === 'candidates'
      ? await registry.listRepoCandidates()
      : kind === 'project'
        ? await registry.createProject(data)
        : kind === 'agent'
          ? await registry.createAgent(data)
          : (() => {
              throw new Error('Uso: os-new.mjs candidates | project <json> | agent <json>');
            })();
  console.log(JSON.stringify(result, null, 2));
} catch (err) {
  console.error(`✗ ${err.message}`);
  process.exit(1);
}
