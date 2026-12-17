FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN npm install -g pnpm@12.28.0
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY packages/contracts packages/contracts
COPY apps/api/package.json apps/api/package.json
RUN --mount=type=cache,id=s/9cb9934d-ed06-46c6-b8d8-7ba3349e7a22-/root/.local/share/pnpm/store,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile --filter @marrai/api...
COPY apps/api apps/api
RUN --mount=type=cache,id=s/9cb9934d-ed06-46c6-b8d8-7ba3349e7a22-/root/.local/share/pnpm/store,target=/root/.local/share/pnpm/store pnpm --filter @marrai/contracts build && pnpm --filter @marrai/api build && pnpm --filter @marrai/api deploy --legacy --prod /runtime && test -f /runtime/dist/server.js && test -f /runtime/node_modules/@marrai/contracts/dist/index.js
FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /runtime/ ./
ENV NODE_ENV=production
USER node
EXPOSE 4000
CMD ["node", "dist/server.js"]
