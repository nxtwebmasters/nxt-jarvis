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

# The natural voice (Kokoro-82M, Apache 2.0). The checksums make sure nothing else was downloaded.
COPY requirements-natural-voice.txt .
RUN pip install --no-cache-dir -r requirements-natural-voice.txt
ARG KOKORO_URL=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
RUN mkdir -p /models/kokoro && cd /models/kokoro \
 && python -c "import sys, urllib.request as u; [u.urlretrieve(sys.argv[1] + '/' + a, b) for a, b in (('kokoro-v1.0.fp16.onnx', 'kokoro.onnx'), ('voices-v1.0.bin', 'voices.bin'))]" "${KOKORO_URL}" \
 && printf '%s  %s\n' c1610a859f3bdea01107e73e50100685af38fff88f5cd8e5c56df109ec880204 kokoro.onnx bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d voices.bin | sha256sum -c -

COPY app ./app
COPY tests ./tests

EXPOSE 8200

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8200"]
