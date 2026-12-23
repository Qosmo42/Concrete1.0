"""Entry point.

    python app.py                 http://127.0.0.1:5000 (this computer only)
    python app.py --lan           also reachable from phones on the same Wi-Fi (http)
    python app.py --lan --https   same, in HTTPS: camera, micro, calls and notifications on phones
    gunicorn app:app              production

HOST, PORT and HTTPS=1 in .env do the same as the options.
"""
import os
import sys

from backend import create_app

app = create_app()

if __name__ == "__main__":
    lan = "--lan" in sys.argv or os.environ.get("HOST") == "0.0.0.0"
    host = "0.0.0.0" if lan else os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "5000"))
    https = "--https" in sys.argv or os.environ.get("HTTPS") == "1"
    ssl = None
    if https:
        from backend.config import BASE_DIR
        from backend.services.localcert import ssl_context
        ssl, how = ssl_context(BASE_DIR)
    if os.environ.get("WERKZEUG_RUN_MAIN") != "true":
        from backend.services.localcert import lan_addresses
        scheme = "https" if https else "http"
        print(f"\n  Ilmova : {scheme}://localhost:{port}")
        if lan:
            for ip in lan_addresses():
                print(f"  Sur le même Wi-Fi : {scheme}://{ip}:{port}")
            if not https:
                print("  (Sur téléphone, la caméra, le micro et les notifications demandent --https.)")
        if https:
            print(f"  HTTPS : {how}")
        print()
    app.run(host=host, port=port, debug=app.config.get("DEBUG", False), ssl_context=ssl)
