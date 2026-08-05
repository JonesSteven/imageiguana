FROM node:22-alpine AS deps
RUN apk add --no-cache openssl
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

FROM node:22-alpine AS builder
RUN apk add --no-cache openssl
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN mkdir -p public
RUN npx prisma generate
RUN npm run build

FROM node:22-alpine AS runner
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
# Prisma query engine + client (standalone tracing can miss the engine binary)
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
# Prisma CLI for running migrations at container start
RUN npm install --no-save --no-package-lock prisma@6

EXPOSE 3000
# Next standalone binds to $HOSTNAME; Kubernetes sets it to the pod name, so
# force 0.0.0.0 at exec time (a Dockerfile ENV would be overridden by kubelet).
CMD ["sh", "-c", "npx prisma migrate deploy && exec env HOSTNAME=0.0.0.0 node server.js"]
