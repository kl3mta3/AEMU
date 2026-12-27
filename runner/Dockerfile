FROM rust:1-bookworm AS build
RUN apt-get update && apt-get install -y --no-install-recommends cmake perl make pkg-config && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY src-tauri/src ./src-tauri/src
COPY workflows ./workflows
COPY runner/Cargo.toml runner/Cargo.lock ./runner/
COPY runner/src ./runner/src
RUN cargo build --release --locked --manifest-path runner/Cargo.toml

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git bash python3 curl && rm -rf /var/lib/apt/lists/* && useradd --create-home --uid 10001 aemu && mkdir /data && chown aemu:aemu /data
COPY --from=build /src/runner/target/release/aemu-runner /usr/local/bin/aemu-runner
USER aemu
ENV AEMU_HOME=/data AEMU_PORT=4790
VOLUME /data
EXPOSE 4790
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD curl -fsS http://127.0.0.1:4790/health || exit 1
CMD ["aemu-runner"]
