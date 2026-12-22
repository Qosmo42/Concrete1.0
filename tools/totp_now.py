"""Print the current 6-digit code for a demo user (so you can demo MFA without a phone). --qr shows a scannable QR."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import pyotp, auth
from db import get_db
user = sys.argv[1]
row = get_db().execute("SELECT otp_secret FROM users WHERE username=?", (user,)).fetchone()
if not row:
    sys.exit("no such user")
if "--qr" in sys.argv:
    import qrcode
    q = qrcode.QRCode(); q.add_data(auth.totp_uri(user, row["otp_secret"])); q.print_ascii(invert=True)
print("Current code:", pyotp.TOTP(row["otp_secret"]).now())
