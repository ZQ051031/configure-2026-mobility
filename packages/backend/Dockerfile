FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY packages/transform/package.json packages/transform/tsconfig.json ./packages/transform/
COPY packages/simulator/package.json packages/simulator/tsconfig.json ./packages/simulator/
COPY packages/backend/package.json packages/backend/tsconfig.json ./packages/backend/
COPY packages/frontend/package.json packages/frontend/tsconfig.json packages/frontend/vite.config.ts packages/frontend/index.html ./packages/frontend/

RUN npm install

COPY packages ./packages
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/package.json ./packages/shared/
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/transform/package.json ./packages/transform/
COPY --from=builder /app/packages/transform/dist ./packages/transform/dist
COPY --from=builder /app/packages/simulator/package.json ./packages/simulator/
COPY --from=builder /app/packages/simulator/dist ./packages/simulator/dist
COPY --from=builder /app/packages/backend/package.json ./packages/backend/
COPY --from=builder /app/packages/backend/dist ./packages/backend/dist
COPY --from=builder /app/packages/frontend/dist ./packages/frontend/dist

EXPOSE 4000
CMD ["node", "packages/backend/dist/server.js"]
