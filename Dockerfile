# Build stage: install every dependency, compile TypeScript, then drop the dev dependencies
FROM node:24-alpine AS build
WORKDIR /usr/src/api
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# Runtime stage: only the compiled app and its production dependencies, run as a non-root user
FROM node:24-alpine
WORKDIR /usr/src/api
ENV NODE_ENV=production
COPY --from=build /usr/src/api/package*.json ./
COPY --from=build /usr/src/api/node_modules ./node_modules
COPY --from=build /usr/src/api/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "dist/main"]
