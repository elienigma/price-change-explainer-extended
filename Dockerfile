FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/.output ./.output
COPY sample_data ./sample_data
RUN mkdir state && chown node:node state
USER node
ENV HOST=0.0.0.0 PORT=3000
CMD ["node",".output/server/index.mjs"]
