# Eonara

- **Qué es**: observatorio y simulador del universo. Plataforma educativa de cosmología
  (Big Bang, galaxias, agujeros negros, materia oscura) con un simulador relativista
  GRRT (Kerr/Schwarzschild, modelo M87*).
- **Repo**: `~/Github/Cosmos` (el README aún la llama "Cosmos.edu")
- **Stack**: React 18 + TypeScript + Vite + Three.js (`@react-three/fiber`) + Tailwind · API PHP nativo (`public/api/`) + MySQL · PWA. Ver `agent.md` y `SERVER-DEPLOYMENT.md` en el repo.
- **Agente**: `dev`

## Estado
Actualizado 2026-10-06. **Ya está bajo git** (la nota anterior de "sin git" estaba obsoleta):
rama `main`, remoto `github.com/jsgarcia87/Eonara`, último commit 2026-10-06. Trabajo reciente:
simulador EVA de la ISS, paseo lunar, iconos lucide en vez de emojis, `agent.md`.
- **3 commits sin subir** a GitHub (`main` va 3 por delante de `origin/main`).
- **15 archivos con cambios sin guardar**: login con 2FA (`verify_2fa.php`, migración SQL), calendario
  cósmico, formulario de captación de leads.
- **Guía técnica del proyecto: `agent.md` en la raíz del repo** (stack, diseño, simulador EVA, verificación).
- ⚠ Seguridad: la versión `v.1.0.1` del historial (ya subido) contenía una contraseña de base de datos y un
  secreto JWT escritos en `public/api/config.php`. La limpieza del 27-09 los quitó del código, pero siguen en el historial.

## Decisiones

## Próximos pasos
- [ ] Cambiar la contraseña de la base de datos y el secreto JWT de producción (estuvieron en el historial público de git)
- [ ] Comprobar en GitHub si el repo `jsgarcia87/Eonara` es público o privado
- [ ] Guardar (commit) el trabajo de 2FA y calendario, y subir los 3 commits pendientes
- [ ] Confirmar que `docs/iss/` (modelo 3D de la ISS, no versionado) llega al servidor al desplegar
- [ ] Revisar los scripts `patch_*.cjs`, `update_planets.cjs` y `replace_update.cjs` de la raíz: ¿siguen haciendo falta?
- [ ] Decidir qué hacer con los emojis que quedan en los datos (`src/data/*.ts`)
