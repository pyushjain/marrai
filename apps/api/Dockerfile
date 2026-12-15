FROM node:24-bookworm-slim
WORKDIR /app
RUN npm install -g pnpm@12.28.0
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY packages/contracts packages/contracts
COPY apps/api apps/api
RUN pnpm install --frozen-lockfile --filter @marrai/api... && pnpm --filter @marrai/api build
WORKDIR /app/apps/api
ENV NODE_ENV=production
USER node
EXPOSE 4000
CMD ["node", "dist/server.js"]
