ARG DOCKER_LIBRARY=docker.io/library

FROM ${DOCKER_LIBRARY}/node:24.24.0-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS builder
WORKDIR /app/webui
COPY webui/package.json webui/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit
COPY webui/ ./
RUN npm run build

FROM ${DOCKER_LIBRARY}/nginx:1.30.4-alpine@sha256:dc5069ad14f19660b141b21236140b91656bf89bbc3e2417c70ae650cd66104c AS nginx-base

FROM nginx-base AS nginx-test-cert
RUN apk add --no-cache openssl \
    && mkdir /cert \
    && openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes \
       -keyout /cert/server.key -out /cert/server.crt -days 1 -subj /CN=build-check

FROM nginx-base AS frontend
RUN rm -f /etc/nginx/conf.d/default.conf \
    && sed -i -e '/^user /d' -e 's#^pid .*#pid /tmp/nginx.pid;#' /etc/nginx/nginx.conf \
    && mkdir -p /etc/nginx/watchtower-tls
COPY webui/nginx.conf /etc/nginx/conf.d/default.conf
RUN --mount=type=bind,from=nginx-test-cert,source=/cert,target=/etc/nginx/watchtower-tls nginx -t
COPY --from=builder /app/webui/dist /usr/share/nginx/html
USER 101:101
EXPOSE 80 443
CMD ["nginx", "-g", "daemon off;"]
