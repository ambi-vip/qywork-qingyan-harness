FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-impress fonts-noto-cjk fonts-liberation2 fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir pypdfium2==5.15.2 Pillow==13.0.0
COPY deploy/renderer.py /renderer.py
USER 1000:1000
CMD ["python", "-u", "/renderer.py"]
