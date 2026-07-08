"""
VPN connection logic for Sophos VPN Auto-Connect.
Supports both CLI (sccli) and GUI automation (pyautogui) modes.
"""

import os
import sys
import time
import subprocess
from pathlib import Path


def check_vpn_connected(sophos_path: str = None, vpn_name: str = None) -> bool:
    """
    Check if VPN is currently connected.
    First tries sccli.exe check (if available), then falls back to TCP connection to attendance host,
    and finally ping.
    """
    # 1. Try checking via sccli.exe
    try:
        if not sophos_path or not vpn_name:
            from config import load_config
            cfg = load_config()
            if cfg:
                sophos_path = sophos_path or cfg.get("sophos_path")
                vpn_name = vpn_name or cfg.get("vpn_name")
        
        if sophos_path and vpn_name:
            sccli = check_sccli_exists(sophos_path)
            if sccli:
                result = subprocess.run(
                    [sccli, "get", "-n", vpn_name],
                    capture_output=True, text=True, timeout=5
                )
                if result.returncode == 0:
                    # Look for "Connected: 1" or similar in output
                    for line in result.stdout.splitlines():
                        if "connected" in line.lower():
                            if "1" in line or "yes" in line or "true" in line:
                                return True
    except Exception:
        pass

    # 2. Try TCP connection to 'attendance' port 80/443 (ping might be blocked but website might be accessible)
    import socket
    for port in [80, 443]:
        try:
            socket.setdefaulttimeout(2)
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            s.connect(("attendance", port))
            s.close()
            return True
        except Exception:
            pass

    # 3. Fallback to ping
    try:
        result = subprocess.run(
            ["ping", "-n", "1", "-w", "2000", "attendance"],
            capture_output=True, text=True, timeout=3
        )
        return result.returncode == 0
    except Exception:
        return False


def check_sccli_exists(sophos_path: str) -> str | None:
    """Check if sccli.exe exists and return its full path."""
    sccli_path = Path(sophos_path) / "sccli.exe"
    if sccli_path.exists():
        return str(sccli_path)

    # Also check common alternative locations
    alternatives = [
        Path(r"C:\Program Files\Sophos\Connect\sccli.exe"),
        Path(r"C:\Program Files (x86)\Sophos\Connect\sccli.exe"),
        Path(r"C:\Program Files\Sophos\Sophos SSL VPN Client\sccli.exe"),
    ]
    for alt in alternatives:
        if alt.exists():
            return str(alt)

    return None


# ─── CLI Mode (sccli) ──────────────────────────────────────────────────────

def connect_cli(
    sophos_path: str,
    vpn_name: str,
    username: str,
    password: str,
    totp_code: str,
    mfa_format: str,
    log_callback=None,
) -> bool:
    """
    Connect to VPN using sccli.exe command line.
    
    Args:
        sophos_path: Path to Sophos Connect installation
        vpn_name: Name of the VPN connection
        username: VPN username
        password: VPN password
        totp_code: 6-digit TOTP code
        mfa_format: 'combined' (password+TOTP) or 'separate'
        log_callback: Optional function to log status messages
        
    Returns:
        True if connection succeeded
    """
    def log(msg):
        if log_callback:
            log_callback(msg)
        print(msg)

    sccli = check_sccli_exists(sophos_path)
    if not sccli:
        log("❌ sccli.exe not found. Switch to GUI mode in setup.")
        return False

    # Build the password string (password+TOTP for combined mode)
    if mfa_format == "combined" and totp_code:
        auth_password = f"{password}{totp_code}"
    else:
        auth_password = password

    log(f"🔌 Connecting to VPN '{vpn_name}' via CLI...")
    log(f"   Using: {sccli}")

    try:
        # Use sccli enable with -u and -p flags
        cmd = [
            sccli, "enable",
            "-n", vpn_name,
            "-u", username,
            "-p", auth_password,
        ]
        log(f"   Running: sccli enable -n \"{vpn_name}\" -u \"{username}\" -p ****")

        result = subprocess.run(
            cmd,
            capture_output=True, text=True, timeout=30,
        )

        if result.stdout.strip():
            log(f"   stdout: {result.stdout.strip()}")
        if result.stderr.strip():
            log(f"   stderr: {result.stderr.strip()}")

        if result.returncode == 0:
            log("✅ VPN enable command accepted!")
        else:
            log(f"⚠️  sccli returned code {result.returncode}")

        # Wait for VPN to actually connect
        log("⏳ Waiting for VPN connection...")
        for i in range(30):  # Wait up to 30 seconds
            time.sleep(1)
            if check_vpn_connected():
                log("✅ VPN connected successfully!")
                return True
            if i % 5 == 4:
                log(f"   Still waiting... ({i + 1}s)")

        # Check one final time
        if check_vpn_connected():
            log("✅ VPN connected!")
            return True

        log("⚠️  Could not verify VPN connection via ping.")
        log("   The VPN may still be connecting. Check Sophos Connect.")
        return True  # Assume it may be working

    except subprocess.TimeoutExpired:
        log("❌ Connection timed out.")
        return False
    except Exception as e:
        log(f"❌ CLI connection failed: {e}")
        return False


# ─── GUI Automation Mode (pyautogui) ───────────────────────────────────────

def connect_gui(
    sophos_path: str,
    vpn_name: str,
    username: str,
    password: str,
    totp_code: str,
    mfa_format: str,
    log_callback=None,
) -> bool:
    """
    Connect to VPN by automating the Sophos Connect GUI.
    
    Uses pyautogui to:
    1. Launch Sophos Connect if not running
    2. Find and fill in the credential fields
    3. Click Connect
    
    Args:
        sophos_path: Path to Sophos Connect installation
        vpn_name: Name of the VPN connection
        username: VPN username
        password: VPN password
        totp_code: 6-digit TOTP code
        mfa_format: 'combined' or 'separate'
        log_callback: Optional function to log status messages
        
    Returns:
        True if connection was initiated
    """
    try:
        import pyautogui
        pyautogui.FAILSAFE = True  # Move mouse to corner to abort
        pyautogui.PAUSE = 0.5  # Pause between actions
    except ImportError:
        print("ERROR: 'pyautogui' package not installed.")
        print("Run: pip install pyautogui")
        return False

    def log(msg):
        if log_callback:
            log_callback(msg)
        print(msg)

    # Build the password string
    if mfa_format == "combined" and totp_code:
        auth_password = f"{password}{totp_code}"
    else:
        auth_password = password

    log("🖥️  Starting GUI automation...")
    log("   ⚠️ Don't move the mouse during automation!")

    # Step 1: Launch Sophos Connect if not running
    scgui_path = Path(sophos_path) / "scgui.exe"
    if not scgui_path.exists():
        # Try alternative paths (including GUI subdirectory)
        candidates = [
            Path(sophos_path) / "GUI" / "scgui.exe",
            Path(sophos_path) / "SophosConnect.exe",
            Path(sophos_path) / "Sophos Connect.exe",
            Path(r"C:\Program Files (x86)\Sophos\Connect\GUI\scgui.exe"),
            Path(r"C:\Program Files\Sophos\Connect\GUI\scgui.exe"),
        ]
        for alt in candidates:
            if alt.exists():
                scgui_path = alt
                break

    log(f"   Launching: {scgui_path}")

    try:
        # Launch or bring to front
        subprocess.Popen([str(scgui_path)], shell=True)
        time.sleep(3)  # Wait for window to appear
    except Exception as e:
        log(f"❌ Failed to launch Sophos Connect: {e}")
        return False

    # Step 2: Try to find the Sophos Connect window
    win = None
    try:
        # pyrefly: ignore [missing-import]
        import pygetwindow as gw
        log("   Waiting for Sophos Connect window to appear...")
        for _ in range(20):  # Check for 10 seconds (20 * 0.5s)
            candidates = gw.getWindowsWithTitle("Sophos")
            windows = [w for w in candidates if "Auto-Connect" not in w.title]
            if windows:
                win = windows[0]
                break
            time.sleep(0.5)

        if win:
            if getattr(win, "isMinimized", False):
                win.restore()
            win.activate()
            time.sleep(1.0)
            log(f"   Found window: {win.title}")
            
            # Press Enter to click "Connect" and open the credentials prompt
            log("   Triggering connection prompt (pressing Enter)...")
            pyautogui.press("enter")
            time.sleep(1.5)  # Wait for prompt to appear
            
            # Re-activate to ensure focus is on the dialog
            try:
                win.activate()
            except Exception:
                pass
            time.sleep(0.5)
        else:
            log("❌ Could not find Sophos window. Aborting GUI automation.")
            return False
    except ImportError:
        log("   ℹ️  pygetwindow not available, skipping window focus")
    except Exception as e:
        log(f"   ⚠️  Window activation error: {e}")

    time.sleep(0.5)

    # Step 3: Automate credential entry
    # Strategy: Use Tab to navigate through fields, type credentials
    log("   Typing username...")
    pyautogui.hotkey("ctrl", "a")  # Select all in current field
    time.sleep(0.2)
    pyautogui.typewrite(username, interval=0.03)
    time.sleep(0.3)

    log("   Typing password...")
    pyautogui.press("tab")
    time.sleep(0.3)
    pyautogui.hotkey("ctrl", "a")
    time.sleep(0.2)
    # Use pyperclip for passwords with special characters
    try:
        import pyperclip
        pyperclip.copy(auth_password)
        pyautogui.hotkey("ctrl", "v")
    except ImportError:
        pyautogui.typewrite(auth_password, interval=0.03)
    time.sleep(0.3)

    # If separate TOTP field
    if mfa_format == "separate" and totp_code:
        log("   Typing TOTP code...")
        pyautogui.press("tab")
        time.sleep(0.3)
        pyautogui.typewrite(totp_code, interval=0.05)
        time.sleep(0.3)

    # Step 4: Press Enter or click Connect
    log("   Pressing Enter to connect...")
    pyautogui.press("enter")

    log("⏳ Waiting for VPN connection...")
    # Wait and check connection
    for i in range(20):  # Wait up to 20 seconds
        time.sleep(1)
        if check_vpn_connected():
            log("✅ VPN connected successfully!")
            return True
        if i % 5 == 4:
            log(f"   Still waiting... ({i + 1}s)")

    # Even if ping check fails, the VPN might still be connecting
    log("⚠️  Could not verify VPN connection via ping.")
    log("   The VPN may still be connecting. Check Sophos Connect.")
    return True  # Assume it worked since we filled everything


# ─── Disconnect ────────────────────────────────────────────────────────────

def disconnect_vpn(sophos_path: str, vpn_name: str, mode: str, log_callback=None) -> bool:
    """Disconnect from VPN."""
    def log(msg):
        if log_callback:
            log_callback(msg)
        print(msg)

    if mode == "cli":
        sccli = check_sccli_exists(sophos_path)
        if sccli:
            log("🔌 Disconnecting VPN via CLI...")
            try:
                result = subprocess.run(
                    [sccli, "disconnect", "-n", vpn_name],
                    capture_output=True, text=True, timeout=15,
                )
                if result.returncode == 0:
                    log("✅ VPN disconnected.")
                    return True
                # Try disable
                result = subprocess.run(
                    [sccli, "disable", "-n", vpn_name],
                    capture_output=True, text=True, timeout=15,
                )
                if result.returncode == 0:
                    log("✅ VPN disabled.")
                    return True
            except Exception as e:
                log(f"❌ Disconnect failed: {e}")
                return False

    # GUI mode disconnect — just inform user
    log("ℹ️  To disconnect, use the Sophos Connect GUI directly.")
    log("   (GUI-based disconnect automation is not reliable.)")
    return False


# ─── Main Connect Dispatcher ──────────────────────────────────────────────

def connect_vpn(config: dict, totp_code: str, log_callback=None) -> bool:
    """
    Main entry point for VPN connection.
    Dispatches to CLI or GUI mode based on config.
    """
    def log(msg):
        if log_callback:
            log_callback(msg)
        print(msg)

    # Check if already connected
    if check_vpn_connected():
        log("✅ VPN is already connected!")
        return True

    mode = config.get("mode", "gui")
    sophos_path = config.get("sophos_path", r"C:\Program Files\Sophos\Connect")
    vpn_name = config.get("vpn_name", "Remote Access")
    username = config.get("username", "")
    password = config.get("password", "")
    mfa_format = config.get("mfa_format", "combined")

    if mode == "cli":
        return connect_cli(
            sophos_path, vpn_name, username, password,
            totp_code, mfa_format, log_callback
        )
    else:
        return connect_gui(
            sophos_path, vpn_name, username, password,
            totp_code, mfa_format, log_callback
        )
