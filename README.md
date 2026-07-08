# 🔐 Sophos VPN Auto-Connect

> Automate your daily Sophos VPN login + attendance portal with a single click.

## ✨ Features

- **One-Click Connect** — Fills username, password, TOTP and connects to VPN
- **Auto TOTP** — Generates 6-digit codes from your secret key (no authenticator app needed)
- **Auto Browser** — Opens `http://attendance/` as soon as VPN connects
- **Encrypted Storage** — Credentials stored with Fernet encryption, never in plaintext
- **Dual Mode** — Works via CLI (`sccli.exe`) or GUI automation (`pyautogui`)
- **Dark-Themed GUI** — Clean tkinter launcher with live TOTP display & activity log

## 📦 Quick Start

### Option 1: Double-Click (Recommended)

1. **First time**: Double-click `setup.bat` to configure your credentials
2. **Daily use**: Double-click `run.bat` to connect and open attendance

### Option 2: Command Line

```bash
# 1. Install dependencies
pip install -r requirements.txt

# 2. First-time setup (stores encrypted credentials)
python main.py --setup

# 3. Connect to VPN + open attendance
python main.py

# 4. Launch the GUI
python main.py --gui
```

## 🛠️ CLI Reference

| Command | Description |
|---------|-------------|
| `python main.py` | Connect VPN + open attendance |
| `python main.py --setup` | Configure credentials |
| `python main.py --disconnect` | Disconnect VPN |
| `python main.py --status` | Check VPN connection status |
| `python main.py --gui` | Launch the GUI |
| `python main.py --no-browser` | Connect without opening browser |

## 🔐 Security

- Credentials are encrypted using `cryptography.fernet` (AES-128-CBC)
- Encryption key is derived from your machine identity + PBKDF2
- Key file is hidden on disk (`~/.sophos-auto/.key`)
- **Never** stores passwords in plaintext
- TOTP secret is stored encrypted — keep your machine secure

## 📱 TOTP Secret

During setup, you'll be asked for your **TOTP Base32 secret key**. This is the seed used to generate 6-digit codes — **not** the codes themselves.

**How to find it:**
- When you first set up TOTP on Sophos, you were given a QR code or a text key
- The text key looks like: `JBSWY3DPEHPK3PXP`
- If you only have a QR code, use a QR scanner to extract the `secret` parameter from the `otpauth://` URL

**If you don't have it**, leave the field blank during setup — you'll be prompted to enter the 6-digit code manually each time.

## ⚙️ How It Works

```
Load Encrypted Config
        │
        ▼
  Generate TOTP Code
        │
        ▼
  Connect Sophos VPN ──► CLI (sccli.exe)
        │                    or
        │               GUI Automation (pyautogui)
        ▼
  Open http://attendance/
```

## 🐛 Troubleshooting

| Issue | Fix |
|-------|-----|
| `sccli.exe` not found | Switch to GUI mode during setup |
| TOTP code invalid | Check your Base32 secret; ensure system clock is accurate |
| GUI automation misses fields | Try running as Administrator |
| VPN connected but attendance won't load | Try `python main.py --no-browser` then open manually |
| Config corrupted | Delete `~/.sophos-auto/` folder and run setup again |

## 📋 Requirements

- Python 3.10+
- Windows 10/11
- Sophos Connect VPN client installed
- Required packages: `pyotp`, `cryptography`, `pyautogui`, `pyperclip`, `pygetwindow`
