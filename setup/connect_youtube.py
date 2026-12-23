"""Connect YouTube: reads the OAuth client file Google gave you, opens the Google sign-in in your browser,
and saves the resulting keys as hidden GitHub secrets. No key is printed.

  python3 setup/connect_youtube.py ~/Downloads/client_secret_XXXX.json
"""
import http.server, json, subprocess, sys, threading, urllib.parse, urllib.request, webbrowser

REPO = "jothebro1234/autopilot"
SCOPES = "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly"
PORT = 8765

c = json.load(open(sys.argv[1]))
c = c.get("installed") or c.get("web")
redirect = f"http://127.0.0.1:{PORT}/"
got = {}


class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        got.update({k: v[0] for k, v in q.items()})
        self.send_response(200); self.send_header("Content-Type", "text/html"); self.end_headers()
        self.wfile.write(b"<h1>YouTube connected. You can close this tab.</h1>" if "code" in got else b"<h1>Not connected. Go back to the chat.</h1>")

    def log_message(self, *a):
        pass


srv = http.server.HTTPServer(("127.0.0.1", PORT), H)
url = "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode({
    "client_id": c["client_id"], "redirect_uri": redirect, "response_type": "code", "scope": SCOPES,
    "access_type": "offline", "prompt": "consent"})
webbrowser.open(url)
print("A Google sign-in opened in your browser. Pick your YouTube channel's account and click Continue / Allow.")
srv.handle_request()
if "code" not in got:
    sys.exit(f"Google said: {got.get('error', 'no answer')}")
data = urllib.parse.urlencode({"code": got["code"], "client_id": c["client_id"], "client_secret": c["client_secret"],
                               "redirect_uri": redirect, "grant_type": "authorization_code"}).encode()
tok = json.load(urllib.request.urlopen("https://oauth2.googleapis.com/token", data))
if "refresh_token" not in tok:
    sys.exit("Google did not give a lasting key. Run this again.")
for name, val in (("YT_CLIENT_ID", c["client_id"]), ("YT_CLIENT_SECRET", c["client_secret"]), ("YT_REFRESH_TOKEN", tok["refresh_token"])):
    subprocess.run(["gh", "secret", "set", name, "-R", REPO], input=val.encode(), check=True, capture_output=True)
req = urllib.request.Request("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
                             headers={"Authorization": f"Bearer {tok['access_token']}"})
ch = json.load(urllib.request.urlopen(req)).get("items", [])
print("Connected YouTube channel:", ch[0]["snippet"]["title"] if ch else "(no channel on this account yet)")
