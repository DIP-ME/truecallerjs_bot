FROM denoland/deno:2.9.8

WORKDIR /app

ENV DENO_DIR=/deno-dir
ENV DENO_NO_UPDATE_CHECK=1

COPY . .

# Download and cache dependencies
RUN deno cache --unstable-kv index.ts

# Application port
EXPOSE 8000

# Start Telegram bot
CMD ["deno", "run", "--unstable-kv", "--allow-net", "--allow-env", "--allow-read", "--allow-write", "index.ts"]
