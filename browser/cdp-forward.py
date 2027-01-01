#!/usr/bin/env python3
# CDP наружу из контейнера браузера: Chromium слушает отладку только на 127.0.0.1:9222 и пускает лишь Host=localhost.
# Пересыльщик слушает :9223 (видно только в сети пользователя u-<user>), подменяет Host на входе и адрес
# в ответах /json, чтобы клиенты (puppeteer, playwright, агент) получали рабочие ws-ссылки.
import os, socket, threading

PUBLIC = os.environ.get("CDP_PUBLIC", "browser:9223").encode()

def pump(src, dst):
    try:
        while True:
            d = src.recv(65536)
            if not d:
                break
            dst.sendall(d)
    except OSError:
        pass
    finally:
        for s in (src, dst):
            try: s.shutdown(socket.SHUT_RDWR)
            except OSError: pass

def read_head(sock):
    buf = b""
    while b"\r\n\r\n" not in buf:
        d = sock.recv(65536)
        if not d or len(buf) > 1 << 20:
            return None, b""
        buf += d
    head, _, rest = buf.partition(b"\r\n\r\n")
    return head.split(b"\r\n"), rest

def header(lines, name):
    for l in lines[1:]:
        k, _, v = l.partition(b":")
        if k.strip().lower() == name:
            return v.strip()
    return None

def without(lines, *names):
    return [lines[0]] + [l for l in lines[1:] if l.partition(b":")[0].strip().lower() not in names]

def handle(c):
    u = None
    try:
        u = socket.create_connection(("127.0.0.1", 9222))
        req, rest = read_head(c)
        if req is None:
            return
        upgrade = (header(req, b"upgrade") or b"").lower() == b"websocket"
        # Обычный запрос — один на соединение: второй ушёл бы со старым Host, и Chromium его отверг бы.
        drop = (b"host",) if upgrade else (b"host", b"connection")
        req = without(req, *drop) + [b"Host: localhost:9222"] + ([] if upgrade else [b"Connection: close"])
        u.sendall(b"\r\n".join(req) + b"\r\n\r\n" + rest)
        if upgrade:
            threading.Thread(target=pump, args=(c, u), daemon=True).start()
            pump(u, c)
            return
        resp, body = read_head(u)
        if resp is None:
            return
        size = header(resp, b"content-length")
        while size is None or len(body) < int(size):
            d = u.recv(65536)
            if not d:
                break
            body += d
        # Адрес в ответе меняется, значит меняется и длина: со старой клиент получал обрезанный JSON или ждал вечно.
        body = body.replace(b"localhost:9222", PUBLIC).replace(b"127.0.0.1:9222", PUBLIC)
        resp = without(resp, b"content-length", b"connection") + [b"Content-Length: %d" % len(body), b"Connection: close"]
        c.sendall(b"\r\n".join(resp) + b"\r\n\r\n" + body)
    except (OSError, ValueError):
        pass
    finally:
        for x in (c, u):
            if x:
                x.close()

s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind(("0.0.0.0", 9223)); s.listen(64)
while True:
    conn, _ = s.accept()
    threading.Thread(target=handle, args=(conn,), daemon=True).start()
