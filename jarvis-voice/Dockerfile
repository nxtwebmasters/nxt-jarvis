FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libsndfile1 && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Bake the speech models into the image so voice works offline after the build.
ARG WHISPER_MODEL=base.en
ARG PIPER_VOICE=en_US-lessac-medium
ENV WHISPER_MODEL=${WHISPER_MODEL} PIPER_VOICE=${PIPER_VOICE} MODELS_DIR=/models
RUN mkdir -p /models/piper /models/whisper \
 && python -m piper.download_voices --download-dir /models/piper "${PIPER_VOICE}" \
 && python -c "import os; from faster_whisper import download_model; download_model(os.environ['WHISPER_MODEL'], cache_dir='/models/whisper')" \
 && python -c "from openwakeword.utils import download_models; download_models(['hey_jarvis'])"

COPY app ./app
COPY tests ./tests

EXPOSE 8200

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8200"]
