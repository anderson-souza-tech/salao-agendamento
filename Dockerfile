# Imagens do salão. Dois alvos:
#   app   → só o site (Next.js standalone), pequeno, sem ferramentas de build
#   tools → migrações, tarefas periódicas e scripts (npm run jobs, create-admin)
# Uso pelo compose.yml; veja docs/docker.md.

ARG NODE_IMAGE=node:24-bookworm-slim

# Dependências e client do Prisma (postinstall roda prisma generate).
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

# Build do site. APP_URL entra no build: next.config.ts decide por ele se envia o HSTS.
FROM deps AS build
ARG APP_URL
RUN test -n "$APP_URL" || (echo 'Defina APP_URL (build arg)' && exit 1)
ENV APP_URL=${APP_URL} NEXT_OUTPUT=standalone NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN npm run build

# Ferramentas: o projeto inteiro, rodando como usuário sem privilégios.
FROM deps AS tools
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY . .
# .mail só é usado com MAIL_MODE=file (homologação local).
RUN mkdir .mail && chown node:node .mail
USER node
CMD ["npm", "run", "jobs"]

# Site.
FROM ${NODE_IMAGE} AS app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
RUN mkdir .mail && chown node:node .mail
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/privacidade').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "server.js"]
