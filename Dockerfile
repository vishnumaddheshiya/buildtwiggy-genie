# Multi-stage Dockerfile for BuildTwiggy Genie API + MCP Server
FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY prisma ./prisma
COPY packages ./packages
COPY services ./services
COPY scripts ./scripts
COPY data ./data

RUN npm install --workspaces --include-workspace-root
RUN npx prisma generate --schema=prisma/schema.prisma
RUN npm run build:backend

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/data ./data
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/services ./services
COPY --from=builder /app/scripts ./scripts

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD wget -qO- http://localhost:4000/health || exit 1

CMD ["node", "services/api/dist/index.js"]
