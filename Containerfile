FROM docker.io/library/node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY test ./test
COPY protocol ./protocol
RUN npm run build && npm prune --omit=dev

FROM docker.io/library/node:24-slim
ENV NODE_ENV=production FCON_HOST=0.0.0.0
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist/src ./dist/src
COPY package.json CHANGELOG.md ./
COPY public ./public
COPY protocol ./protocol
COPY migrations ./migrations
USER node
EXPOSE 4680
HEALTHCHECK CMD ["node", "-e", "fetch('http://127.0.0.1:4680/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/src/server/main.js"]
