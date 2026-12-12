# Imaginea aplicației, în două etape:
#   1. „client”: construiește interfața din client/src (React + Vite) → client/dist
#   2. imaginea finală: serverul Express + interfața construită (fără uneltele de build)

# ---- 1. build-ul interfeței ----------------------------------------------------------
FROM node:22-alpine AS client
WORKDIR /client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/index.html client/vite.config.js ./
COPY client/src src
RUN npm run build

# ---- 2. imaginea finală -------------------------------------------------------------------
FROM node:22-alpine

WORKDIR /app

# Întâi doar dependențele, ca Docker să le refolosească din cache când schimbi codul.
COPY server/package.json server/package-lock.json server/
RUN npm --prefix server ci --omit=dev

COPY server/src server/src
COPY server/db server/db
COPY server/scripts server/scripts
COPY server/public server/public
COPY --from=client /client/dist client/dist

RUN mkdir -p server/uploads && chown -R node:node server/uploads
USER node

ENV NODE_ENV=production PORT=3001
EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s \
  CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1

CMD ["node", "--disable-warning=ExperimentalWarning", "server/src/index.js"]
