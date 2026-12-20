"""Only the internal Compose network can submit a slide deck. No app volumes are mounted."""
import base64
import io
import json
import os
import signal
import subprocess
import tempfile
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pypdfium2 as pdfium

MB = 1024 * 1024


def preview(data, folder):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries = archive.infolist()
        if len(entries) > 6000 or sum(e.file_size for e in entries) > 400 * MB:
            raise ValueError('演示文稿解压后过大')
        if 'ppt/presentation.xml' not in archive.namelist() or any(
            e.filename.lower().endswith('vbaproject.bin') for e in entries
        ):
            raise ValueError('请上传不含宏的 PPTX 演示文稿')
    source = folder / 'deck.pptx'
    source.write_bytes(data)
    proc = subprocess.Popen([
        'soffice', '-env:UserInstallation=' + (folder / 'profile').as_uri(), '--headless',
        '--norestore', '--convert-to', 'pdf:impress_pdf_Export', '--outdir', str(folder), str(source)
    ], env={**os.environ, 'HOME': str(folder)}, start_new_session=True, stdout=subprocess.DEVNULL)
    try:
        proc.wait(50)
    except subprocess.TimeoutExpired:
        os.killpg(proc.pid, signal.SIGKILL)
        proc.wait()
        raise ValueError('演示文稿转换超时，请简化文件后重试') from None
    pages = []
    total = 0
    with pdfium.PdfDocument(str(source.with_suffix('.pdf'))) as pdf:
        if not 1 <= len(pdf) <= 100:
            raise ValueError('请上传 1 到 100 页的演示文稿')
        for page in pdf:
            bitmap = page.render(scale=1360 / max(page.get_size()))
            buf = io.BytesIO()
            bitmap.to_pil().convert('RGB').save(buf, 'JPEG', quality=86)
            bitmap.close()
            page.close()
            total += buf.tell()
            if total > 32 * MB:
                raise ValueError('预览图片超过 32 MB，请拆分演示文稿')
            pages.append(base64.b64encode(buf.getvalue()).decode('ascii'))
    return pages


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        size = int(self.headers.get('Content-Length', 0))
        if self.path != '/preview' or not 0 < size <= 80 * MB:
            self.send_error(400)
            return
        try:
            with tempfile.TemporaryDirectory() as folder:
                result = {'pages': preview(self.rfile.read(size), Path(folder))}
        except ValueError as error:
            result = {'message': str(error)}
        except Exception:
            result = {'message': '无法生成预览，请确认 PPTX 未加密且能正常打开'}
        body = json.dumps(result).encode()
        self.send_response(200 if 'pages' in result else 422)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


HTTPServer(('0.0.0.0', 8080), Handler).serve_forever()
