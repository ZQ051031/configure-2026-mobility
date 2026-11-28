FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY packages/simulator/package.json packages/simulator/tsconfig.json ./packages/simulator/

RUN npm install --workspace=@fleetpulse/shared --workspace=@fleetpulse/simulator

COPY packages/shared/src ./packages/shared/src
COPY packages/simulator/src ./packages/simulator/src

RUN npm run build -w @fleetpulse/shared && npm run build -w @fleetpulse/simulator

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/package.json ./packages/shared/
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/simulator/package.json ./packages/simulator/
COPY --from=builder /app/packages/simulator/dist ./packages/simulator/dist

CMD ["node", "packages/simulator/dist/cli.js"]
