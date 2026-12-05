"""One-time Garmin login, run on your own Mac (Garmin often blocks logins from cloud servers).

    python3 login_once.py

Asks for your Garmin email, password and (if enabled) the MFA code, then copies a token
to the clipboard. Paste it into the app: Profile → Garmin connection → token.
Your password is sent only to Garmin and is never saved or printed.
"""

import base64
import getpass
import subprocess
import sys

from garminconnect import Garmin


def main() -> None:
    email = input("Garmin email: ").strip()
    password = getpass.getpass("Garmin password: ")
    g = Garmin(email, password, prompt_mfa=lambda: input("MFA code (from email/app): ").strip())
    g.login()
    token = base64.b64encode(g.client.dumps().encode()).decode()
    try:
        subprocess.run(["pbcopy"], input=token.encode(), check=True)
        print("\n✓ Logged in. The token is in your clipboard – paste it into the app.")
        print("  (On an iPhone signed in to the same Apple ID, Universal Clipboard lets you paste it there directly.)")
    except Exception:
        print("\n✓ Logged in. Copy this token into the app:\n")
        print(token)
    print("\nThe token is a secret: don't share it. If Garmin later asks to log in again, just run this script again.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(1)
