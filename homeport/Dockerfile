# Homeport · imagen para CT100
# La web va ya compilada en web/dist (CT100 tiene 2 GB y Vite + three.js no caben al compilar).
# Tras cambiar algo de web/: npm run build y commit de web/dist.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data PORT=3100
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && mkdir -p /data && chown node:node /data
COPY server ./server
COPY web/dist ./web/dist
USER node
VOLUME /data
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3100/api/health || exit 1
CMD ["node", "server/index.js"]
