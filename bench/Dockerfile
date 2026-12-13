# Load generator / test client image (Python + pymongo).
# BENCH_BASE can be overridden (see README "offline image"), default is the official Python image.
ARG BENCH_BASE=python:3.12-slim
FROM ${BENCH_BASE}
RUN python3 -c "import pymongo" 2>/dev/null || pip install --no-cache-dir pymongo==4.10.1
WORKDIR /app
COPY . /app
CMD ["python3", "run_bench.py", "--help"]
