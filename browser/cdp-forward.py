#!/usr/bin/env python3
# CDP наружу из контейнера браузера: Chromium слушает отладку только на 127.0.0.1:9222 и пускает лишь Host=localhost.
# Пересыльщик слушает :9223 (видно только в сети пользователя u-<user>), подменяет Host на входе и адрес
# в ответах /json, чтобы клиенты (puppeteer, playwright, агент) получали рабочие ws-ссылки.
import os, socket, threading

PUBLIC = os.environ.get("CDP_PUBLIC", "browser:9223").encode()

def pump(src, dst, rewrite=None):
    try:
        while True:
            d = src.recv(65536)
            if not d:
                break
            if rewrite:
                d = rewrite(d)
            dst.sendall(d)
    except OSError:
        pass
    finally:
        for s in (src, dst):
            try: s.shutdown(socket.SHUT_RDWR)
            except OSError: pass

def handle(c):
    try:
        u = socket.create_connection(("127.0.0.1", 9222))
    except OSError:
        c.close(); return
    first = [True]
    def inbound(d):
        if first[0]:
            first[0] = False
            head, sep, rest = d.partition(b"\r\n\r\n")
            lines = [b"Host: localhost:9222" if l.lower().startswith(b"host:") else l for l in head.split(b"\r\n")]
            d = b"\r\n".join(lines) + sep + rest
        return d
    def outbound(d):
        return d.replace(b"localhost:9222", PUBLIC).replace(b"127.0.0.1:9222", PUBLIC)
    threading.Thread(target=pump, args=(c, u, inbound), daemon=True).start()
    pump(u, c, outbound)

s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind(("0.0.0.0", 9223)); s.listen(64)
while True:
    conn, _ = s.accept()
    threading.Thread(target=handle, args=(conn,), daemon=True).start()
