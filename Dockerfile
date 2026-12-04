# ── Etapa 1: build de Expo Web ────────────────────────────────────
FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG EXPO_PUBLIC_API_URL=""

# Expo lee variables desde archivos .env, no desde ENV de Docker.
# Escribimos el valor del ARG en .env para que Expo lo encuentre.
RUN echo "EXPO_PUBLIC_API_URL=${EXPO_PUBLIC_API_URL}" > .env

RUN npx expo export --platform web

# ── Etapa 2: servir con nginx ─────────────────────────────────────
FROM nginx:alpine

COPY --from=builder /app/dist /usr/share/nginx/html

COPY nginx.conf /etc/nginx/nginx.conf

# Script que crea las carpetas temporales antes de iniciar nginx
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 80

ENTRYPOINT ["/entrypoint.sh"]
