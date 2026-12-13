FROM denoland/deno:alpine-2.9.9
WORKDIR /app
COPY deno.json index.html privacy.html terms.html manifest.webmanifest sw.js icon.svg icon-180.png icon-192.png icon-512.png ./
COPY js ./js
COPY css ./css
COPY fonts ./fonts
COPY vendor ./vendor
COPY email ./email
COPY server ./server
RUN deno check server/main.ts
USER deno
EXPOSE 8080
CMD ["run", "--no-prompt", "--cached-only", "--allow-read=/app", "--allow-env", "--allow-net", "server/main.ts"]
