FROM node:24.24.0-alpine3.25@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS builder
WORKDIR /build

# install dependencies + cache them
COPY packages/*/package*.json package*.json ./
COPY packages/app/package*.json ./packages/app/
COPY packages/board/package*.json ./packages/board/
RUN npm ci --unsafe-perm

# copy + build project
COPY . /build
RUN npm run build


FROM node:24.24.0-alpine3.25@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS prod-builder
WORKDIR /prod-build

# copy production assets
COPY --from=builder /build/packages/app ./packages/app

# install production dependencies
RUN (cd packages/app && npm prune --omit=dev)


FROM node:24.24.0-alpine3.25@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
EXPOSE 3000
ENV NODE_ENV=production

COPY --from=prod-builder /prod-build .

RUN addgroup -S app && \
    adduser -S -g app app && \
    chown -R app:app .

USER app

WORKDIR /app/packages/app

CMD ["node", "./bin/wuffle"]
