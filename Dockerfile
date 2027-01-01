FROM node:22-bookworm-slim

# System dependencies: Python 3 (Transcript-Pipeline), ffmpeg (Whisper fallback),
# Chromium + fonts (puppeteer-core PDF rendering)
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    python3-venv \
    ffmpeg \
    chromium \
    fonts-liberation \
    fonts-noto-core \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV CHROME_EXECUTABLE_PATH=/usr/bin/chromium
ENV PYTHON_BIN=/opt/venv/bin/python
ENV NODE_ENV=production

WORKDIR /app

# Install Python Transcript-Pipeline dependencies in an isolated venv
COPY Transcript-Pipeline/requirements.txt ./Transcript-Pipeline/requirements.txt
RUN python3 -m venv /opt/venv \
  && /opt/venv/bin/pip install --no-cache-dir --upgrade pip \
  && /opt/venv/bin/pip install --no-cache-dir -r Transcript-Pipeline/requirements.txt

# Install Backend Node dependencies
COPY Backend/package.json Backend/package-lock.json ./Backend/
RUN cd Backend && npm ci

# Copy Backend + Transcript-Pipeline source
COPY Backend ./Backend
COPY Transcript-Pipeline ./Transcript-Pipeline

# Build TypeScript backend + copy Handlebars/CSS templates to dist/
RUN cd Backend && npm run build && npm prune --omit=dev && mkdir -p /app/Backend/exports

WORKDIR /app/Backend

ENV PORT=5000
ENV TRANSCRIPT_PIPELINE_DIR=../Transcript-Pipeline
ENV EXPORTS_DIR=/app/Backend/exports

EXPOSE 5000

CMD ["node", "dist/server.js"]
