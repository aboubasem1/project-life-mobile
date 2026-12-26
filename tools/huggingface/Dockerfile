FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir 'faster-whisper==1.2.1'
# Only the public model snapshot is fetched. No user media or API key is needed.
RUN python -c "from faster_whisper.utils import download_model; download_model('Systran/faster-whisper-small', output_dir='/opt/model', revision='536b0662742c02347bc0e980a01041f333bce120')" \
    && rm -rf /opt/model/.cache
ENV HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 HF_HUB_DISABLE_TELEMETRY=1 PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=2
WORKDIR /app
COPY worker.py .
USER 65534:65534
CMD ["python", "worker.py"]
