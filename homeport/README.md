# Homeport

La página de inicio del servidor convertida en puerto espacial. Sustituye a Homepage en CT100.

- **Ciudades**: cada proyecto de Docker Compose es una ciudad y cada contenedor una casa. Las ventanas
  se encienden con la CPU; una baliza ámbar o roja avisa de un contenedor con problemas o parado.
- **Puerto**: el nodo de Proxmox (`pve`), en el centro. De ahí salen todas las naves.
- **Bóveda**: el almacenamiento de copias (`raspi-backups`), con un anillo que sube según se llena.
- **Naves**: cada orden despega del puerto, vuela a su destino, trabaja con su haz y vuelve.
  Cuando una ciudad supera el umbral de CPU, le llega una nave de actividad sola; cuando Proxmox
  lanza una copia programada, también se ve volar.
- **Tablón de salidas**: las últimas misiones con su estado. Clic para ver el detalle (log,
  coincidencias de una búsqueda, resultado de la patrulla).

| Orden | Color | Qué hace |
|---|---|---|
| Copia de proyecto | azul | `.tar.gz` de las carpetas del proyecto + volcado SQL de sus bases de datos, en el NAS |
| Copia del servidor | azul | `vzdump` de `BACKUP_VMIDS` en `BACKUP_STORAGE` (modo snapshot, zstd) |
| Buscar | verde | Busca un texto en los logs de todas las ciudades o de una, en la última hora, día o semana |
| Reiniciar | ámbar | Reinicia un contenedor o una ciudad entera (pide confirmación) |
| Patrulla | lila | Llama a la web de cada servicio y apunta cuáles no responden |
| Rutinas | — | Cualquiera de las anteriores a su hora: `cada 30m`, `cada 6h`, `diario 03:30`, `lunes 04:00` |

## Probarlo sin servidor

```bash
cd homeport
npm install
npm run build
npm start            # http://localhost:3100 · modo demo con datos de ejemplo
```

Para desarrollar con recarga: `npm run dev` (Vite en :5190 con proxy a la API en :3100).

`web/dist` va compilado en el repo: CT100 tiene 2 GB y compilar Vite con three.js allí se queda sin
memoria. Si cambias algo de `web/`, ejecuta `npm run build` y sube también `web/dist`.

## Desplegar en CT100

Supone Docker y Docker Compose dentro de CT100 (donde ya corren Homepage, Dozzle y Uptime Kuma).

### 1. Token de Proxmox con lo mínimo

En la shell del nodo `pve` (no en CT100):

```bash
pveum role add Homeport -privs "Sys.Audit VM.Audit VM.Backup Datastore.Audit Datastore.AllocateSpace"
pveum user add homeport@pve --comment "Homeport"
pveum aclmod / -user homeport@pve -role Homeport
pveum user token add homeport@pve dashboard --privsep 0
```

El último comando enseña el secreto **una sola vez**: cópialo a `PVE_TOKEN_SECRET`.
Con ese rol Homeport puede ver el estado y lanzar copias, pero no puede borrar, parar ni
modificar máquinas.

### 2. Subir y arrancar

Copia la carpeta `homeport/` a CT100 (por ejemplo a `/opt/homeport`, por SFTP o con `git clone`) y:

```bash
cd /opt/homeport
cp .env.example .env     # rellena PVE_TOKEN_SECRET y pon un HOMEPORT_TOKEN
docker compose up -d --build
```

Abre `http://<ip-de-CT100>:3100`. La primera orden pedirá el `HOMEPORT_TOKEN`; queda guardado en ese navegador.

### 3. Retirar Homepage

Cuando te convenza, para Homepage y pon `HOMEPORT_PORT` al puerto que usaba (3000 por defecto).

## Vida en el mapa

- **Vehículos:** cada ciudad tiene una carretera hasta el puerto. Los vehículos son su tráfico de red
  real (lo que miden las estadísticas de Docker): carril de entrada = datos que recibe, de salida =
  datos que envía. Más bytes por segundo, más vehículos y más rápidos. Durante una copia, los
  camiones van a la bóveda.
- **Flujo interno:** mientras una ciudad trabaja, puntos de luz van y vienen entre su web y su base
  de datos.
- **OVNIs:** son los agentes del Agentic OS (dev, taskoria, writer). En reposo dan vueltas sobre la
  torre del puerto. Cuando uno trabaja, vuela a la ciudad de su proyecto y la ilumina con un haz:
  si revisa, las partículas suben; si edita, bajan. Los proyectos que no viven en el servidor
  aparecen como estaciones al fondo del mapa.

Para que los OVNIs se muevan, el Agentic OS del Mac tiene que enviar su estado. En el `.env` de la
raíz del repo (en el Mac):

```bash
HOMEPORT_URL=http://192.168.0.79:3100
```

`scripts/agent-status.mjs` (hook) y el panel del OS lo envían a `POST /api/agents` cada vez que un
agente empieza o termina. Es solo para mostrar: Homeport no ejecuta nada de lo que recibe.

## Copias de proyecto

Cada ciudad es un proyecto. Su copia es un `.tar.gz` con:

- las carpetas y volúmenes que montan sus contenedores (leídos en solo lectura desde `/host`),
- un volcado SQL de cada MariaDB/MySQL/Postgres, hecho con `exec` dentro del propio contenedor
  (la contraseña se lee de su entorno; Homeport no la ve),
- un `manifest.json` que dice qué hay dentro y qué se saltó.

Se guardan en `BACKUP_DIR/<proyecto>/` y se conservan las últimas N (3, 7, 14 o 30). Se lanzan y se
programan desde la ciudad o desde la bóveda, y se descargan desde la ciudad.

El destino es una carpeta del NAS montada en CT100. Una vez, en el nodo `pve`:

```bash
mkdir -p /mnt/pve/raspi-backups/homeport && touch /mnt/pve/raspi-backups/homeport/.homeport-destino
pct set 100 -mp0 /mnt/pve/raspi-backups/homeport,mp=/mnt/homeport-backups
```

La marca `.homeport-destino` evita copiar al disco de CT100 si el montaje falla: sin ella, Homeport
no lanza copias de proyecto y lo avisa en la bóveda.

Restaurar es manual por ahora: `tar -xzf` y, para la base de datos,
`docker exec -i <contenedor> mariadb -uroot -p < db/<contenedor>.sql`.

## Chat

El botón **Preguntar** responde al instante con los datos en vivo a lo más habitual (qué está
caído, recursos y núcleos, copias, rutinas, un proyecto por su nombre, incluida su ficha del
Agentic OS). Lo demás lo contesta un modelo local (llama.cpp con Qwen2.5 1.5B, solo CPU) con un
resumen del estado como contexto. Nada sale de la red. Sin el servicio `llm`, el chat sigue
funcionando con datos.

## Vigía, médico y mecánico

Tres agentes que viven en el servidor, con su OVNI. No dependen del Mac.

- **Vigía** (sin IA): cada `VIGIA_MINUTOS` mira contenedores, almacenamientos y las API de Docker y
  Proxmox. Abre una incidencia si el fallo sigue en dos rondas seguidas.
- **Médico**: lee los logs de cada incidencia nueva y propone causa y arreglo. Es de solo lectura.
  Primero mira si fue una parada limpia, después la API (si está activada) y las reglas para fallos
  típicos. El modelo local solo opina si nada de eso encaja, y siempre con confianza baja: es pequeño
  y se inventa causas.
- **Mecánico**: reinicia un servicio cuando lo pides (con `HOMEPORT_TOKEN`), comprueba que se mantiene
  en pie y se planta tras dos intentos. No hay reinicios automáticos.

Un servicio parado queriendo se marca con «Está parado a propósito» y deja de vigilarse.

**Motor del médico.** `MEDICO_MOTOR=local` (por defecto) usa el modelo del chat y nada sale de la red.
Para la API de Claude: `MEDICO_MOTOR=api` y `MEDICO_API_KEY`. Tener la clave puesta no basta para que
se envíe nada. Antes de que los lea cualquier modelo, los logs pasan por `redact.js`, que tapa
contraseñas, tokens, correos e IP públicas por patrones: reduce el riesgo, no lo elimina.

**Telegram.** Con `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID` avisa al diagnosticar y al recuperarse.
El mensaje lleva el diagnóstico, no los logs.

Límite: si cae CT100 entero, el vigía cae con él. Para eso hace falta un vigilante en otra máquina.

## Etiquetas

Homeport lee las etiquetas de Homepage, así que lo que ya tengas etiquetado se respeta.

| Etiqueta | Para qué |
|---|---|
| `homeport.city` · `homepage.group` | Ciudad (si no, el proyecto de Compose o el nombre del contenedor) |
| `homeport.name` · `homepage.name` | Nombre de la casa |
| `homeport.url` · `homepage.href` | Enlace de «Abrir» y destino de la patrulla (si no, el primer puerto publicado) |
| `homeport.hide: "true"` | No aparece en el mapa |

## Qué guarda

En el volumen `homeport-data`: `missions.json` (últimas 60 misiones), `routines.json` e
`incidents.json` (incidencias y servicios sin vigilar).
Las rutinas de ejemplo (patrulla horaria, búsqueda de errores a las 08:00 y copia del domingo)
vienen apagadas; se encienden desde el panel. Si ya tienes una copia programada en Proxmox,
no enciendas la del domingo: la de Proxmox ya se ve volar sola.

## Estructura

```
server/   API (Express) · docker.js y proxmox.js hablan con cada API · missions.js corre las órdenes
          · routines.js las programa · demo.js simula todo sin servidor
web/      React + react-three-fiber · scene/Scene.jsx dibuja el mapa · ui/Panels.jsx la torre,
          el tablón y los paneles
```
