"""
Encrypted configuration management for Sophos VPN Auto-Connect.
Stores credentials securely using Fernet encryption.
"""

import os
import sys
import io
import json
import base64
import getpass
import hashlib
from pathlib import Path

# Fix Windows console encoding for emoji/unicode output
if sys.platform == "win32" and not getattr(sys.stdout, "_utf8_wrapped", False):
    try:
        sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
        sys.stdout._utf8_wrapped = True
        sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", errors="replace")
        sys.stderr._utf8_wrapped = True
    except Exception:
        pass

try:
    from cryptography.fernet import Fernet
except ImportError:
    print("ERROR: 'cryptography' package not installed.")
    print("Run: pip install cryptography")
    sys.exit(1)


CONFIG_DIR = Path.home() / ".sophos-auto"
CONFIG_FILE = CONFIG_DIR / "config.enc"
KEY_FILE = CONFIG_DIR / ".key"


def _get_or_create_key() -> bytes:
    """Get or create a Fernet encryption key tied to this machine."""
    if KEY_FILE.exists():
        return KEY_FILE.read_bytes()

    # Generate a key derived from machine-specific data + random salt
    salt = os.urandom(16)
    machine_id = f"{os.getlogin()}@{os.environ.get('COMPUTERNAME', 'unknown')}"
    raw = hashlib.pbkdf2_hmac("sha256", machine_id.encode(), salt, 100_000)
    key = base64.urlsafe_b64encode(raw)

    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    KEY_FILE.write_bytes(salt + key)
    # Hide the key file on Windows
    try:
        import ctypes
        ctypes.windll.kernel32.SetFileAttributesW(str(KEY_FILE), 0x02)  # HIDDEN
    except Exception:
        pass

    return salt + key


def _get_fernet() -> Fernet:
    """Get a Fernet instance with the stored key."""
    data = _get_or_create_key()
    key = data[16:]  # Skip the 16-byte salt prefix
    return Fernet(key)


def save_config(config: dict) -> None:
    """Encrypt and save configuration to disk."""
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    fernet = _get_fernet()
    encrypted = fernet.encrypt(json.dumps(config).encode())
    CONFIG_FILE.write_bytes(encrypted)
    print(f"✅ Configuration saved to {CONFIG_FILE}")


def load_config() -> dict | None:
    """Load and decrypt configuration from disk."""
    if not CONFIG_FILE.exists():
        return None
    try:
        fernet = _get_fernet()
        decrypted = fernet.decrypt(CONFIG_FILE.read_bytes())
        return json.loads(decrypted.decode())
    except Exception as e:
        print(f"❌ Failed to load config: {e}")
        print("   Run setup again to reconfigure.")
        return None


def config_exists() -> bool:
    """Check if configuration file exists."""
    return CONFIG_FILE.exists()


def delete_config() -> None:
    """Delete stored configuration."""
    if CONFIG_FILE.exists():
        CONFIG_FILE.unlink()
        print("🗑️  Configuration deleted.")
    if KEY_FILE.exists():
        KEY_FILE.unlink()


def run_setup() -> dict:
    """Interactive setup wizard to collect and store credentials."""
    print("=" * 55)
    print("  🔧 Sophos VPN Auto-Connect — First-Time Setup")
    print("=" * 55)
    print()

    # Username
    username = input("  VPN Username: ").strip()
    if not username:
        print("❌ Username cannot be empty.")
        sys.exit(1)

    # Password (hidden input)
    password = getpass.getpass("  VPN Password: ")
    if not password:
        print("❌ Password cannot be empty.")
        sys.exit(1)

    # TOTP Secret
    print()
    print("  📱 TOTP Secret Key (Base32)")
    print("  ─────────────────────────────────────────────")
    print("  This is the secret seed from your authenticator")
    print("  app setup (NOT the 6-digit code).")
    print("  Example: JBSWY3DPEHPK3PXP")
    print("  Leave blank to enter TOTP manually each time.")
    print()
    totp_secret = input("  TOTP Secret (or Enter to skip): ").strip().replace(" ", "").upper()

    # VPN Connection Name
    print()
    vpn_name = input("  VPN Connection Name (as shown in Sophos Connect): ").strip()
    if not vpn_name:
        vpn_name = "Remote Access"  # Common default

    # Automation Mode
    print()
    print("  🔌 Automation Mode:")
    print("  1) CLI (sccli.exe) — Recommended if available")
    print("  2) GUI Automation (pyautogui) — If CLI not available")
    print()

    mode_choice = input("  Select mode [1/2] (default: 2): ").strip()
    mode = "cli" if mode_choice == "1" else "gui"

    # Sophos Connect path
    default_path = r"C:\Program Files\Sophos\Connect"
    sophos_path = input(f"  Sophos Connect install path [{default_path}]: ").strip()
    if not sophos_path:
        sophos_path = default_path

    # Password + TOTP format
    print()
    print("  🔑 MFA Format:")
    print("  1) Combined: password+TOTP (e.g., MyPass123456)")
    print("  2) Separate: TOTP entered in a second field")
    print()
    mfa_choice = input("  Select format [1/2] (default: 1): ").strip()
    mfa_format = "combined" if mfa_choice != "2" else "separate"

    # Attendance URL
    attendance_url = input("  Attendance URL [http://attendance/]: ").strip()
    if not attendance_url:
        attendance_url = "http://attendance/"

    config = {
        "username": username,
        "password": password,
        "totp_secret": totp_secret,
        "vpn_name": vpn_name,
        "mode": mode,
        "sophos_path": sophos_path,
        "mfa_format": mfa_format,
        "attendance_url": attendance_url,
    }

    save_config(config)

    print()
    print("  ✅ Setup complete! Run the tool to connect.")
    print()

    return config


if __name__ == "__main__":
    run_setup()
