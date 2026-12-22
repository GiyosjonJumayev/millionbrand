FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# The home page is pre-rendered at build time from a throwaway empty database, then refreshed
# from the real one (DATA_DIR=/data) within seconds of the first visit.
RUN DATA_DIR=/tmp/build-data SEED=empty npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data PORT=3000
COPY --from=build /app ./
# Mount persistent storage at /data on your host (a Railway volume, a Fly volume, a Docker -v).
# No VOLUME line: Railway refuses Dockerfiles that declare one.
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm", "start"]
