"""
Sophos VPN Auto-Connect — Tkinter GUI Launcher.
A polished, modern GUI for one-click VPN connection.
"""

import sys
import time
import threading
import tkinter as tk
from tkinter import ttk, scrolledtext, messagebox
from datetime import datetime

from config import load_config, run_setup, config_exists, delete_config
from totp_gen import generate_totp, get_time_remaining
from vpn_connect import connect_vpn, disconnect_vpn, check_vpn_connected
from browser_open import open_attendance


# ─── Color Palette ──────────────────────────────────────────────────────────
COLORS = {
    "bg": "#0f0f1a",
    "surface": "#1a1a2e",
    "surface_hover": "#242442",
    "accent": "#6c63ff",
    "accent_hover": "#7b73ff",
    "success": "#00d68f",
    "danger": "#ff4757",
    "warning": "#ffa502",
    "text": "#e8e8f0",
    "text_dim": "#8888aa",
    "border": "#2a2a4a",
    "log_bg": "#12121f",
}


class VPNApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("Sophos VPN Auto-Connect")
        self.root.geometry("520x680")
        self.root.resizable(False, False)
        self.root.configure(bg=COLORS["bg"])

        # Try to set icon (optional)
        try:
            self.root.iconbitmap(default="")
        except Exception:
            pass

        self.is_connected = False
        self.is_busy = False
        self.config = None

        self._build_ui()
        self._load_state()
        self._start_status_checker()

    def _build_ui(self):
        """Build the entire UI."""
        # ─── Header ───
        header = tk.Frame(self.root, bg=COLORS["bg"], pady=20)
        header.pack(fill="x")

        title = tk.Label(
            header,
            text="🔐 Sophos VPN",
            font=("Segoe UI", 22, "bold"),
            fg=COLORS["text"],
            bg=COLORS["bg"],
        )
        title.pack()

        subtitle = tk.Label(
            header,
            text="Auto-Connect & Attendance Portal",
            font=("Segoe UI", 10),
            fg=COLORS["text_dim"],
            bg=COLORS["bg"],
        )
        subtitle.pack()

        # ─── Status Card ───
        status_frame = tk.Frame(self.root, bg=COLORS["surface"], padx=20, pady=15)
        status_frame.pack(fill="x", padx=20, pady=(0, 10))
        # Rounded corner simulation via border
        status_frame.configure(highlightbackground=COLORS["border"], highlightthickness=1)

        status_row = tk.Frame(status_frame, bg=COLORS["surface"])
        status_row.pack(fill="x")

        tk.Label(
            status_row,
            text="Status",
            font=("Segoe UI", 10),
            fg=COLORS["text_dim"],
            bg=COLORS["surface"],
        ).pack(side="left")

        self.status_label = tk.Label(
            status_row,
            text="● Checking...",
            font=("Segoe UI", 11, "bold"),
            fg=COLORS["warning"],
            bg=COLORS["surface"],
        )
        self.status_label.pack(side="right")

        # User & VPN info
        self.info_label = tk.Label(
            status_frame,
            text="",
            font=("Segoe UI", 9),
            fg=COLORS["text_dim"],
            bg=COLORS["surface"],
            anchor="w",
            justify="left",
        )
        self.info_label.pack(fill="x", pady=(10, 0))

        # TOTP display
        totp_frame = tk.Frame(status_frame, bg=COLORS["surface"])
        totp_frame.pack(fill="x", pady=(10, 0))

        tk.Label(
            totp_frame,
            text="TOTP:",
            font=("Segoe UI", 9),
            fg=COLORS["text_dim"],
            bg=COLORS["surface"],
        ).pack(side="left")

        self.totp_label = tk.Label(
            totp_frame,
            text="──────",
            font=("Consolas", 16, "bold"),
            fg=COLORS["accent"],
            bg=COLORS["surface"],
        )
        self.totp_label.pack(side="left", padx=(10, 0))

        self.totp_timer = tk.Label(
            totp_frame,
            text="",
            font=("Segoe UI", 9),
            fg=COLORS["text_dim"],
            bg=COLORS["surface"],
        )
        self.totp_timer.pack(side="right")

        # ─── Action Buttons ───
        btn_frame = tk.Frame(self.root, bg=COLORS["bg"], pady=10)
        btn_frame.pack(fill="x", padx=20)

        # Connect button
        self.connect_btn = tk.Button(
            btn_frame,
            text="⚡  Connect & Open Attendance",
            font=("Segoe UI", 12, "bold"),
            fg="white",
            bg=COLORS["accent"],
            activebackground=COLORS["accent_hover"],
            activeforeground="white",
            border=0,
            padx=20,
            pady=12,
            cursor="hand2",
            command=self._on_connect,
        )
        self.connect_btn.pack(fill="x", pady=(0, 8))
        self.connect_btn.bind("<Enter>", lambda e: self.connect_btn.config(bg=COLORS["accent_hover"]))
        self.connect_btn.bind("<Leave>", lambda e: self.connect_btn.config(bg=COLORS["accent"]))

        # Secondary buttons row
        sec_frame = tk.Frame(btn_frame, bg=COLORS["bg"])
        sec_frame.pack(fill="x")

        self.disconnect_btn = tk.Button(
            sec_frame,
            text="🔌 Disconnect",
            font=("Segoe UI", 10),
            fg=COLORS["text"],
            bg=COLORS["surface"],
            activebackground=COLORS["surface_hover"],
            activeforeground=COLORS["text"],
            border=0,
            padx=15,
            pady=8,
            cursor="hand2",
            command=self._on_disconnect,
        )
        self.disconnect_btn.pack(side="left", fill="x", expand=True, padx=(0, 4))

        self.setup_btn = tk.Button(
            sec_frame,
            text="⚙️  Setup",
            font=("Segoe UI", 10),
            fg=COLORS["text"],
            bg=COLORS["surface"],
            activebackground=COLORS["surface_hover"],
            activeforeground=COLORS["text"],
            border=0,
            padx=15,
            pady=8,
            cursor="hand2",
            command=self._on_setup,
        )
        self.setup_btn.pack(side="right", fill="x", expand=True, padx=(4, 0))

        # ─── Log Panel ───
        log_frame = tk.Frame(self.root, bg=COLORS["bg"], padx=20, pady=10)
        log_frame.pack(fill="both", expand=True, pady=(0, 5))

        tk.Label(
            log_frame,
            text="Activity Log",
            font=("Segoe UI", 9),
            fg=COLORS["text_dim"],
            bg=COLORS["bg"],
            anchor="w",
        ).pack(fill="x")

        self.log_text = scrolledtext.ScrolledText(
            log_frame,
            font=("Consolas", 9),
            fg=COLORS["text_dim"],
            bg=COLORS["log_bg"],
            insertbackground=COLORS["text"],
            selectbackground=COLORS["accent"],
            border=0,
            padx=10,
            pady=10,
            wrap="word",
            state="disabled",
            height=12,
        )
        self.log_text.pack(fill="both", expand=True, pady=(5, 0))

        # ─── Footer ───
        footer = tk.Frame(self.root, bg=COLORS["bg"], pady=8)
        footer.pack(fill="x")

        tk.Label(
            footer,
            text="Move mouse to top-left corner to abort GUI automation",
            font=("Segoe UI", 8),
            fg=COLORS["text_dim"],
            bg=COLORS["bg"],
        ).pack()

    def _load_state(self):
        """Load configuration and update UI."""
        if config_exists():
            self.config = load_config()
            if self.config:
                user = self.config.get("username", "?")
                vpn = self.config.get("vpn_name", "?")
                mode = self.config.get("mode", "gui").upper()
                self.info_label.config(
                    text=f"👤 {user}   |   🔌 {vpn}   |   🔧 {mode}"
                )
                self._log(f"Configuration loaded for {user}")
                self._update_totp()
            else:
                self.info_label.config(text="⚠️  Config corrupted — run Setup")
                self._log("Failed to load config. Run Setup.")
        else:
            self.info_label.config(text="⚠️  Not configured — run Setup first")
            self._log("No configuration found. Click Setup to get started.")

    def _log(self, msg: str):
        """Append a message to the log panel."""
        def _write():
            self.log_text.config(state="normal")
            timestamp = datetime.now().strftime("%H:%M:%S")
            self.log_text.insert("end", f"[{timestamp}] {msg}\n")
            self.log_text.see("end")
            self.log_text.config(state="disabled")
        self.root.after(0, _write)

    def _update_status(self, connected: bool):
        """Update the status indicator."""
        self.is_connected = connected
        if connected:
            self.status_label.config(text="● Connected", fg=COLORS["success"])
        else:
            self.status_label.config(text="● Disconnected", fg=COLORS["danger"])

    def _update_totp(self):
        """Update the TOTP display."""
        if not self.config:
            return

        secret = self.config.get("totp_secret", "")
        if secret:
            code = generate_totp(secret)
            remaining = get_time_remaining(secret)
            self.totp_label.config(text=code)
            self.totp_timer.config(text=f"{remaining}s")
        else:
            self.totp_label.config(text="Manual")
            self.totp_timer.config(text="")

        # Refresh every second
        self.root.after(1000, self._update_totp)

    def _start_status_checker(self):
        """Periodically check VPN connection status."""
        def check():
            try:
                connected = check_vpn_connected()
                self.root.after(0, lambda: self._update_status(connected))
            except Exception:
                pass
            self.root.after(15000, check)  # Check every 15 seconds

        # Initial check after 1 second
        self.root.after(1000, check)

    def _set_busy(self, busy: bool):
        """Enable/disable buttons during operations."""
        self.is_busy = busy
        state = "disabled" if busy else "normal"
        self.connect_btn.config(state=state)
        self.disconnect_btn.config(state=state)

        if busy:
            self.connect_btn.config(text="⏳ Connecting...", bg=COLORS["warning"])
        else:
            self.connect_btn.config(
                text="⚡  Connect & Open Attendance", bg=COLORS["accent"]
            )

    def _on_connect(self):
        """Handle Connect button click."""
        if self.is_busy:
            return

        if not self.config:
            messagebox.showwarning(
                "Setup Required",
                "Please run Setup first to configure your credentials.",
            )
            return

        self._set_busy(True)
        self._log("Starting connection flow...")

        def connect_thread():
            try:
                # Generate TOTP
                secret = self.config.get("totp_secret", "")
                if secret:
                    remaining = get_time_remaining(secret)
                    if remaining < 5:
                        self._log(f"TOTP expiring in {remaining}s, waiting for fresh code...")
                        time.sleep(remaining + 1)

                    totp_code = generate_totp(secret)
                    self._log(f"TOTP generated: {totp_code}")
                else:
                    # Can't prompt in GUI thread easily, use empty
                    self._log("No TOTP secret configured — using empty TOTP")
                    totp_code = ""

                # Connect VPN
                success = connect_vpn(self.config, totp_code, log_callback=self._log)

                if success:
                    self.root.after(0, lambda: self._update_status(True))
                    # Open browser
                    time.sleep(2)
                    url = self.config.get("attendance_url", "http://attendance/")
                    open_attendance(url, log_callback=self._log)
                    self._log("✅ All done!")
                else:
                    self._log("❌ Connection may have failed.")

            except Exception as e:
                self._log(f"❌ Error: {e}")
            finally:
                self.root.after(0, lambda: self._set_busy(False))

        thread = threading.Thread(target=connect_thread, daemon=True)
        thread.start()

    def _on_disconnect(self):
        """Handle Disconnect button click."""
        if self.is_busy or not self.config:
            return

        self._log("Disconnecting VPN...")
        disconnect_vpn(
            self.config.get("sophos_path", ""),
            self.config.get("vpn_name", ""),
            self.config.get("mode", "gui"),
            log_callback=self._log,
        )
        self._update_status(False)

    def _on_setup(self):
        """Handle Setup button click — opens terminal for interactive setup."""
        self._log("Opening setup wizard in terminal...")
        import subprocess
        subprocess.Popen(
            ["cmd", "/c", "start", "cmd", "/k", sys.executable, "config.py"],
            cwd=str(__file__).rsplit("\\", 1)[0] if "\\" in __file__ else ".",
        )
        # Reload config after a delay
        self.root.after(30000, self._load_state)


def launch_gui():
    """Launch the GUI application."""
    root = tk.Tk()
    app = VPNApp(root)
    root.mainloop()


if __name__ == "__main__":
    launch_gui()
