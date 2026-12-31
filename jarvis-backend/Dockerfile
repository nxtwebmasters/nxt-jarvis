
# ==========================================
# Stage 1: Builder
# ==========================================
FROM node:20-alpine AS builder

WORKDIR /app

# Install OpenSSL 3 and certificates
RUN apk add --no-cache openssl ca-certificates

# Install dependencies
COPY package*.json ./
RUN npm install

# Copy Prisma schema and generate client
COPY prisma ./prisma

RUN openssl version
RUN npx prisma generate

# Copy TypeScript configuration and source
COPY tsconfig.json ./
COPY src ./src

# Compile TypeScript
RUN npm run build


# ==========================================
# Stage 2: Production
# ==========================================
FROM node:20-alpine AS production

WORKDIR /app

ENV NODE_ENV=production

# Prisma requires OpenSSL at runtime too
RUN apk add --no-cache openssl ca-certificates

# Copy application dependencies
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules

# Copy Prisma files and compiled application
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/dist ./dist

EXPOSE 4100

# Apply database schema and start backend
CMD ["sh", "-c", "npx prisma db push --skip-generate && node dist/server.js"]
