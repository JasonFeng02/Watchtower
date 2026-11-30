FROM node:22-alpine AS builder
WORKDIR /app/webui
COPY webui/package.json webui/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY webui/ ./
RUN npm run build

FROM nginx:1.30.4-alpine@sha256:dc5069ad14f19660b141b21236140b91656bf89bbc3e2417c70ae650cd66104c AS frontend
RUN rm -f /etc/nginx/conf.d/default.conf
COPY webui/nginx.conf /etc/nginx/conf.d/default.conf
RUN nginx -t
COPY --from=builder /app/webui/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
