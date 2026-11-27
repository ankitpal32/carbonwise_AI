# syntax=docker/dockerfile:1

# ==============================================================================
# CarbonWise AI — Multi-Stage Dockerfile
# Provides a self-contained, lightweight container with React SPA & API server.
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Build the React client application
# ------------------------------------------------------------------------------
FROM node:20-alpine AS builder

WORKDIR /app

# Copy dependency manifests first to optimize Docker layer caching
COPY package*.json ./

# Install dependencies required for building the Vite bundle
RUN npm ci

# Copy the remaining project source files
COPY . .

# Compile production assets into /app/dist
RUN npm run build

# ------------------------------------------------------------------------------
# Stage 2: Production runtime environment
# ------------------------------------------------------------------------------
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5173
ENV HOST=0.0.0.0

# Enforce security best practice: run container as non-root user
USER node

# Copy package manifests, compiled frontend, server, and API logic
COPY --chown=node:node package*.json ./
COPY --chown=node:node --from=builder /app/dist ./dist
COPY --chown=node:node --from=builder /app/api ./api
COPY --chown=node:node server.js ./

# Expose the application port
EXPOSE 5173

# Container healthcheck using Node.js native fetch (no curl/wget dependency)
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5173) + '/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Start CarbonWise AI production server
CMD ["node", "server.js"]
