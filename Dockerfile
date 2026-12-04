FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=3600 \
    HOST=0.0.0.0 \
    XML_DATA_DIR=/data/xml \
    IMPORT_DIR=/data/imports

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY server.js ./
COPY src ./src
COPY public ./public

RUN mkdir -p /data/imports && chown node:node /data/imports

USER node

EXPOSE 3600

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3600)+'/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
