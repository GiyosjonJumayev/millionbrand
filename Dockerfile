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
VOLUME /data
EXPOSE 3000
CMD ["npm", "start"]
