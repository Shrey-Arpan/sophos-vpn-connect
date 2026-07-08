"""
Sophos VPN Auto-Connect — CLI Entry Point.

Usage:
    python main.py              # Connect to VPN and open attendance
    python main.py --setup      # Run first-time setup
    python main.py --disconnect # Disconnect from VPN
    python main.py --status     # Check VPN connection status
    python main.py --gui        # Launch the GUI
"""

import sys
import io
import os
import argparse

# Fix Windows console encoding for emoji/unicode output
if sys.platform == "win32" and not getattr(sys.stdout, "_utf8_wrapped", False):
    os.environ.setdefault("PYTHONIOENCODING", "utf-8")
    try:
        sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
        sys.stdout._utf8_wrapped = True
        sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", errors="replace")
        sys.stderr._utf8_wrapped = True
    except Exception:
        pass

from config import load_config, run_setup, config_exists
from totp_gen import generate_totp, get_time_remaining, prompt_totp_manual
from vpn_connect import connect_vpn, disconnect_vpn, check_vpn_connected
from browser_open import open_attendance


def main():
    parser = argparse.ArgumentParser(
        description="🔐 Sophos VPN Auto-Connect & Attendance Portal",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python main.py              Connect to VPN + open attendance
  python main.py --setup      Configure your credentials
  python main.py --disconnect Disconnect from VPN
  python main.py --status     Check connection status
  python main.py --gui        Launch the GUI version
        """,
    )
    parser.add_argument("--setup", action="store_true", help="Run first-time setup")
    parser.add_argument("--disconnect", action="store_true", help="Disconnect VPN")
    parser.add_argument("--status", action="store_true", help="Check VPN status")
    parser.add_argument("--gui", action="store_true", help="Launch GUI")
    parser.add_argument("--no-browser", action="store_true", help="Skip opening browser")

    args = parser.parse_args()

    # ─── GUI Mode ───
    if args.gui:
        from gui_launcher import launch_gui
        launch_gui()
        return

    # ─── Setup Mode ───
    if args.setup:
        run_setup()
        return

    # ─── Status Check ───
    if args.status:
        if check_vpn_connected():
            print("✅ VPN is connected.")
        else:
            print("❌ VPN is not connected.")
        return

    # ─── Disconnect ───
    if args.disconnect:
        config = load_config()
        if not config:
            print("❌ No configuration found. Run: python main.py --setup")
            return
        disconnect_vpn(
            config.get("sophos_path", ""),
            config.get("vpn_name", ""),
            config.get("mode", "gui"),
        )
        return

    # ─── Connect Flow ───
    print()
    print("  🚀 Sophos VPN Auto-Connect")
    print("  " + "─" * 40)
    print()

    # Step 1: Load config
    if not config_exists():
        print("  ⚠️  No configuration found. Running setup...")
        print()
        config = run_setup()
    else:
        config = load_config()
        if not config:
            sys.exit(1)

    print(f"  👤 User: {config['username']}")
    print(f"  🔌 VPN:  {config['vpn_name']}")
    print(f"  🔧 Mode: {config['mode'].upper()}")
    print()

    # Step 2: Generate or prompt for TOTP
    totp_secret = config.get("totp_secret", "")
    if totp_secret:
        totp_code = generate_totp(totp_secret)
        remaining = get_time_remaining(totp_secret)
        print(f"  🔑 TOTP: {totp_code} (expires in {remaining}s)")

        # If less than 5 seconds remaining, wait for next code
        if remaining < 5:
            print(f"  ⏳ TOTP expiring soon, waiting for fresh code...")
            import time
            time.sleep(remaining + 1)
            totp_code = generate_totp(totp_secret)
            remaining = get_time_remaining(totp_secret)
            print(f"  🔑 New TOTP: {totp_code} (expires in {remaining}s)")
    else:
        print("  ℹ️  No TOTP secret configured.")
        totp_code = prompt_totp_manual()

    print()

    # Step 3: Connect VPN
    success = connect_vpn(config, totp_code)

    if not success:
        print()
        print("  ❌ VPN connection may have failed.")
        print("  Try connecting manually and run: python main.py --status")
        sys.exit(1)

    # Step 4: Open attendance portal
    if not args.no_browser:
        print()
        import time
        time.sleep(2)  # Brief pause for VPN to fully establish
        attendance_url = config.get("attendance_url", "http://attendance/")
        open_attendance(attendance_url)

    print()
    print("  ✅ All done! Happy attendance! 🎉")
    print()


if __name__ == "__main__":
    main()
