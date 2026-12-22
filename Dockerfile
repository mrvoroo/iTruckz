# ---------- iTruckz: صورة الإنتاج (Railway أو أي سيرفر) ----------
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

FROM node:22-alpine AS build
WORKDIR /app
# المتغيرات العامة تنحط وقت البناء (Railway يمررها تلقائياً كـ build args)
ARG NEXT_PUBLIC_ROOT_DOMAIN
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
# فرع التجربة الأونلاين بس (ما يتدمجش): صفحة البداية قدام الموقع
COPY --from=build --chown=app:app /app/scripts/demo ./scripts/demo
USER app
EXPOSE 3000
CMD ["node", "scripts/demo/online.mjs"]
