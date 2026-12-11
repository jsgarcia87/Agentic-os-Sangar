# Homeport · imagen para CT100
# La web va ya compilada en web/dist (CT100 tiene poca RAM para compilar Vite + three.js).
# Tras cambiar algo de web/: npm run build y commit de web/dist.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data PORT=3100
# GNU tar para las copias de proyecto (el de busybox no admite varios -C ni ignorar ficheros que cambian).
RUN apk add --no-cache tar
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && mkdir -p /data
COPY server ./server
COPY web/dist ./web/dist
# Corre como root dentro del contenedor para poder LEER las carpetas de los proyectos (montadas en
# solo lectura en /host) y escribir las copias en el NAS. No tiene acceso de escritura al resto del sistema.
VOLUME /data
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3100/api/health || exit 1
CMD ["node", "server/index.js"]
