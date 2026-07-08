"""
TOTP code generation for Sophos VPN Auto-Connect.
Generates time-based one-time passwords from stored secret.
Uses a 20-second interval as configured for Sophos.
"""

# TOTP interval in seconds (default is 30s, Sophos/user uses 20s)
TOTP_INTERVAL = 20

import sys
import time

try:
    # pyrefly: ignore [missing-import]
    import pyotp
except ImportError:
    print("ERROR: 'pyotp' package not installed.")
    print("Run: pip install pyotp")
    sys.exit(1)


# Time drift offset in seconds to correct for system clock mismatch
TIME_DRIFT_OFFSET = 20


def generate_totp(secret: str) -> str:
    """
    Generate the current TOTP code from a Base32 secret.
    
    Args:
        secret: Base32-encoded TOTP secret key
        
    Returns:
        6-digit TOTP code as a string
    """
    if not secret:
        return ""
    
    try:
        totp = pyotp.TOTP(secret, interval=TOTP_INTERVAL)
        return totp.at(time.time() + TIME_DRIFT_OFFSET)
    except Exception as e:
        print(f"❌ Failed to generate TOTP: {e}")
        print("   Check that your TOTP secret is a valid Base32 string.")
        return ""


def get_time_remaining(secret: str) -> int:
    """
    Get seconds remaining before the current TOTP code expires.
    
    Args:
        secret: Base32-encoded TOTP secret key
        
    Returns:
        Seconds remaining (0–20)
    """
    if not secret:
        return 0
    totp = pyotp.TOTP(secret, interval=TOTP_INTERVAL)
    adjusted_time = time.time() + TIME_DRIFT_OFFSET
    return totp.interval - (int(adjusted_time) % totp.interval)


def verify_totp(secret: str, code: str) -> bool:
    """
    Verify a TOTP code against the secret.
    Useful for testing during setup.
    
    Args:
        secret: Base32-encoded TOTP secret key
        code: 6-digit TOTP code to verify
        
    Returns:
        True if the code is valid
    """
    if not secret or not code:
        return False
    totp = pyotp.TOTP(secret, interval=TOTP_INTERVAL)
    return totp.verify(code)


def prompt_totp_manual() -> str:
    """Prompt user to manually enter TOTP code."""
    print()
    code = input("  🔑 Enter your TOTP code: ").strip()
    if len(code) != 6 or not code.isdigit():
        print("  ⚠️  TOTP code should be 6 digits.")
    return code


if __name__ == "__main__":
    # Quick test
    test_secret = input("Enter TOTP secret to test: ").strip()
    if test_secret:
        code = generate_totp(test_secret)
        remaining = get_time_remaining(test_secret)
        print(f"Current TOTP: {code} (expires in {remaining}s)")
