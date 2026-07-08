"""
Browser helper — opens the attendance URL after VPN connects.
"""

import webbrowser
import time


def open_attendance(url: str = "http://attendance/", log_callback=None) -> bool:
    """
    Open the attendance portal in the default browser.
    
    Args:
        url: The attendance portal URL
        log_callback: Optional function to log status messages
        
    Returns:
        True if browser was opened successfully
    """
    def log(msg):
        if log_callback:
            log_callback(msg)
        print(msg)

    log(f"🌐 Opening {url} in browser...")

    try:
        webbrowser.open(url)
        log("✅ Browser opened!")
        return True
    except Exception as e:
        log(f"❌ Failed to open browser: {e}")
        return False


if __name__ == "__main__":
    open_attendance()
