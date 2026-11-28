# Condense Application (Custom Transform) Dockerfile
# Connect this repository directly in Condense Applications -> Build & Publish as Custom Transform.
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY packages/transform/package.json packages/transform/tsconfig.json ./packages/transform/

RUN npm install --workspace=@fleetpulse/shared --workspace=@fleetpulse/transform

COPY packages/shared/src ./packages/shared/src
COPY packages/transform/src ./packages/transform/src

RUN npm run build -w @fleetpulse/shared && npm run build -w @fleetpulse/transform

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV HEALTH_PORT=8080

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/package.json ./packages/shared/
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/transform/package.json ./packages/transform/
COPY --from=builder /app/packages/transform/dist ./packages/transform/dist

EXPOSE 8080
CMD ["node", "packages/transform/dist/kafka-runner.js"]
