"""Static server for the Playwright suite: python -m http.server with a bigger listen backlog.

The stock server queues 5 pending connections. Chromium opens many at once while the sequence
frames load, and the overflow is refused (net::ERR_CONNECTION_REFUSED), which showed up as random
failed frame loads and console errors in the tests. Not a site problem; a real host has no such limit.
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class Server(ThreadingHTTPServer):
    request_queue_size = 256
    daemon_threads = True


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 4173
    Server(('', port), partial(SimpleHTTPRequestHandler, directory='.')).serve_forever()
