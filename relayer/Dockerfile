# DeWEB Launchpad relayer
# Stage 1 builds the TypeScript; stage 2 keeps only what is needed to run it.
# Secrets (RELAYER_PRIVATE_KEY) are NOT baked in: Coolify passes them as environment variables at runtime.

FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# --include=dev: the build needs TypeScript even if NODE_ENV=production is passed in at build time
RUN npm ci --include=dev
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:20-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY THIRD_PARTY_NOTICES.md ./
# the owner's inbox page, served at /inbox/ (built from web/ with npm run build:inbox)
COPY public ./public
USER node
EXPOSE 8000
CMD ["node", "dist/src/index.js"]
