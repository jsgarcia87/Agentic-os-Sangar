# Ideación · Módulo de automatización social + Modo OVNIs

> **Documento de trabajo**, sin desarrollar todavía.
> **Objetivo:** Tener la idea "plasmada" para retomarla más adelante, con Claude Code o en sesión de diseño.
> **Fecha:** Julio 2026

---

## 1. Módulo de automatización de redes sociales (estilo Metricool)

### Objetivo
Que el motor de workflows no solo mueva datos entre sistemas, sino que sepa **generar y publicar contenido de marca** de forma autónoma o semi-autónoma: blog → LinkedIn, calendario de publicaciones, multi-red, con la voz de marca aplicada automáticamente — no genérica.

### El concepto clave: "Brand Kit" como objeto de primera clase
Ahora mismo la voz editorial de Sangar Studio vive en tu cabeza y en las skills que usas conmigo. La idea es convertirla en un **objeto de datos** que el motor pueda alimentar a cualquier nodo generativo:

```
BrandKit {
  nombre: "Sangar Studio · LinkedIn"
  tono: "informal, disruptivo, irónico, sin jerga corporativa"
  estructura: "hook con caso real → nombrar el mecanismo → cierre con inversión"
  ejemplos_de_referencia: [ "7 herramientas de IA en 3 meses / coleccionar ansiedad...", ... ]
  reglas: { max_hashtags: 4, emoji: "solo al final, nunca decorativo" }
  paleta_visual: { ... }  // para imágenes/carruseles, no solo texto
  prohibiciones: [ "gradientes en piezas de marca", "bullet lists en el cuerpo" ]
}
```

Un Brand Kit no es exclusivo de Sangar Studio — si algún día esto es producto, cada cliente tendría el suyo. El tuyo sería simplemente el primero, ya con todas las reglas que ya usas hoy.

### Nuevos tipos de nodo que esto requiere
El motor actual (`trigger`/`logic`/`action`/`data`) no tiene aún dos categorías que este módulo necesita:

- **Nodo generativo con contexto de marca** — "Generar copy" — recibe el contenido origen (artículo del blog) + el Brand Kit, y llama a un LLM con ese contexto como parte del prompt. Categoría nueva: `ai`.
- **Nodo de aprobación humana** — "Revisar y aprobar" — pausa el workflow y espera una acción manual (aprobar / editar / rechazar) antes de continuar. Esto es un patrón distinto a todo lo que existe hoy: el motor tendría que soportar ejecuciones que quedan "en espera" indefinidamente, no solo pendiente/corriendo/éxito/error.
- **Nodos de publicación por red** — LinkedIn, Instagram, X, TikTok — cada uno con su propia autenticación OAuth (esto es lo más costoso de construir: cada red tiene su propio proceso de app review para poder publicar vía API).
- **Nodo de métricas post-publicación** — recoge impresiones/likes/comentarios unos días después, para retroalimentar qué funciona (y quizá, más adelante, ajustar el Brand Kit con lo que mejor rinde).

### Flujo de ejemplo
```
Nuevo artículo publicado en el blog (trigger)
   → Generar copy LinkedIn (nodo IA + Brand Kit Sangar)
   → Revisar y aprobar (pausa hasta que tú apruebes desde el móvil/Notion)
   → Programar publicación (fecha/hora del calendario editorial)
   → Publicar en LinkedIn
   → Esperar 48h
   → Recoger métricas → guardar en Notion (base de datos de rendimiento editorial)
```

### Por qué esto encaja con lo que ya tienes
Tu workflow de producción de contenido (draft LinkedIn → crítica → reescritura → infografías → HTML → imagen 1200×627) ya es, de hecho, un pipeline. Este módulo no inventa el proceso — lo que hace es automatizar los pasos mecánicos (programar, publicar, medir) y dejar el criterio editorial donde debe estar: en el nodo de aprobación, contigo revisando antes de que salga nada.

### Retos honestos a tener en cuenta
- Las APIs de publicación de LinkedIn/Instagram/TikTok exigen procesos de verificación de app (no es solo "pedir una API key"); esto puede tardar semanas y a veces requiere una empresa verificada.
- Meter un LLM en el pipeline significa nuevos costes (tokens) y nueva superficie de error (contenido que "suena mal" y necesita revisión — de ahí que el nodo de aprobación no sea opcional en el diseño, es el corazón de la fiabilidad del sistema).

---

## 2. Modo OVNIs — capa visual creativa

### La idea, tal cual la has planteado
Un modo visual alternativo del editor (o una vista ambiental separada): una ciudad en 3D vista desde cierta altura, con naves (OVNIs) flotando sobre ella, cada una con un haz de luz que "absorbe" partículas de conocimiento desde los edificios mientras el sistema trabaja.

### Por qué me gusta
No es solo decoración — puede ser una **capa de significado real** sobre el motor de workflows, no un fondo bonito y ya. La ciudad puede representar tu infraestructura real:

```
Cada edificio  = una integración/fuente de datos (Notion, WordPress, Slack, Mailchimp, TaSkoria...)
Cada OVNI      = un workflow activo, patrullando entre los edificios que usa
El haz de luz  = se enciende cuando ese workflow está ejecutando un nodo que toca ese edificio — la "absorción" ocurre en tiempo real, sincronizada con la ejecución de verdad
Partículas     = cada partícula = un registro de datos procesado (un lead, un nodo de Notion creado, un mensaje de Slack enviado)
```

Así, cuando ejecutas el workflow del ejemplo de antes, verías literalmente el OVNI sobrevolando la torre-Notion, un haz encendiéndose, partículas subiendo — en vez de un spinner o una barra de progreso. Es la misma filosofía que ya usaste en el mockup del editor (el pulso que viaja por las conexiones), llevada a una escala mucho más ambiciosa y lúdica.

### Conexión directa con El Archivo del Universo
Ya tienes un motor conceptual muy cercano: objetos geométricos flotando en un espacio cósmico, mapeados a contenido real (artículos del blog). El Modo OVNIs es, en cierto sentido, el mismo lenguaje visual — "objetos flotantes en el espacio, cada uno representando algo real" — aplicado a infraestructura en vez de a contenido editorial. Vale la pena diseñarlos pensando en un lenguaje visual compartido entre ambos proyectos, aunque el código no se comparta.

### Alcance sugerido por fases (para no atacarlo todo de golpe)
1. **Fase decorativa (✅ IMPLEMENTADA - Fase 1)** — ciudad 3D low-poly interactiva con `@react-three/fiber` y `@react-three/drei`, accesible mediante el toggle `"🛸 Modo OVNIs"` en la barra superior.
2. **Fase de mapeo (✅ IMPLEMENTADA - Fase 2)** — mapeo dinámico en tiempo real del grafo del workflow: cada nodo en `nodes` se convierte en una Torre 3D (cuya posición 2D se proyecta al suelo cósmico y su color/categoría se adapta a los tokens visuales). Cada conexión `edge` genera un conducto de datos físico en el suelo por el que viajan fotones animados entre edificios, y el inspector HUD muestra las propiedades configuradas del nodo real (`node.data.fields`).
3. **Fase de sincronización real** — el haz se enciende y las partículas suben exactamente cuando el motor ejecuta un nodo que toca esa integración (usando los eventos que ya emite `executor.js` en el log de ejecución).
4. **Fase ambiental permanente** — modo protector de pantalla / vista de "estado del sistema" que corre incluso sin que estés mirando el editor, como un latido visual de que todo funciona.

### Consideraciones técnicas (para cuando se desarrolle)
- Three.js es la opción natural para el 3D; low-poly reduce el coste de assets y encaja con el look "mundo en miniatura" en vez de foto-realista.
- El haz de absorción se puede lograr con un cono semitransparente (additive blending) + un sistema de partículas simple viajando a lo largo de una curva vertical — técnica estándar, no hace falta shader custom complejo para la fase 1.
- Si esto vive dentro del propio editor (no en una vista aparte), tendría que convivir con el canvas de React Flow sin competir por atención — probablemente como fondo de una vista distinta ("Vista de sistema" / "Vista OVNI") a la que cambias con un toggle, no superpuesto al lienzo de edición.

---

## Preguntas abiertas para cuando retomes esto
- ¿El Modo OVNIs vive dentro de esta misma app de automatización, o es una vista/proyecto independiente que consume sus datos (como un "panel de estado")?
- Para el Brand Kit: ¿un kit único (el de Sangar) para empezar, o diseñar ya el modelo de datos pensando en multi-marca por si esto se convierte en producto?
- ¿Qué red social es la prioridad real de publicación automática — LinkedIn primero (ya tienes el proceso editorial ahí) antes de meterte en el lío de verificación de apps de Meta/TikTok?
