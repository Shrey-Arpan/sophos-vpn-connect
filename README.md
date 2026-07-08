# 🔐 Sophos VPN Auto-Connect (TypeScript)

> Automate your daily Sophos VPN login + attendance portal with a single click. Now built with Node.js, TypeScript, and a premium Web Dashboard.

---

## ✨ Features

* **One-Click Connect** — Automatically fills username, password, generated TOTP, and connects to VPN.
* **Auto TOTP** — Generates 6-digit codes on the fly using a 20-second interval (no authenticator app needed).
* **Auto Browser** — Launches your default browser to `http://attendance/` as soon as the VPN connection is active.
* **Encrypted Storage** — Stores credentials with Fernet encryption under `~/.sophos-auto/`. *Fully compatible with configurations created by the previous Python version.*
* **Dual Mode** — Operates silently via Sophos CLI (`sccli.exe`) or automates input fields using a robust native PowerShell SendKeys runner (eliminating heavy compiled native dependencies).
* **Premium Web Dashboard** — A beautiful, dark-themed responsive GUI showing status indicator, live-refreshing TOTP circular progress bar, dynamic console logs, and settings editor.

---

## 📦 Quick Start

### Option 1: Double-Click (Recommended)

1. **First-time configuration**: Double-click `setup.bat` to run the setup wizard and configure your credentials.
2. **Daily use**: Double-click `run.bat` to start the local server and automatically launch the Web Dashboard in your default browser.

### Option 2: Command Line

```bash
# 1. Install dependencies
npm install

# 2. Compile TypeScript
npm run build

# 3. First-time setup (interactive terminal menu)
npm run cli -- --setup

# 4. Launch the Web Dashboard GUI
npm run prod-gui
```

---

## 🛠️ CLI Reference

You can execute commands directly from the terminal:

| Command | Description |
|---------|-------------|
| `npm run cli` | Connect VPN + open attendance |
| `npm run cli -- --setup` | Configure / overwrite credentials |
| `npm run cli -- --disconnect` | Disconnect VPN (CLI mode only) |
| `npm run cli -- --status` | Check VPN connection status |
| `npm run cli -- --no-browser` | Connect without opening browser |
| `npm run cli -- --gui` | Start web dashboard server without auto-opening browser |

---

## 🔐 Security

* Credentials are encrypted using Node's native `crypto` module implementing standard **Fernet (AES-128-CBC)**.
* Encryption key is derived from your machine identity (login user and computer name) using PBKDF2 hashing.
* Key and data files are hidden on disk in your home directory (`~/.sophos-auto/`).
* **Never** stores passwords or secrets in plaintext.

---

## 📱 TOTP Secret

During setup, you'll be asked for your **TOTP Base32 secret key**. This is the seed used to generate 6-digit codes — **not** the codes themselves.

**How to find it:**
* When you first set up TOTP on Sophos, you were given a QR code or a text key.
* The text key looks like: `JBSWY3DPEHPK3PXP`.
* If you only have a QR code, use a QR scanner to extract the `secret` parameter from the `otpauth://` URL.

**If you don't have it**, leave the field blank during setup — you'll be prompted to enter the 6-digit code manually each time.

---

## ⚙️ How It Works

```
Load Encrypted Config
        │
        ▼
  Generate TOTP Code (otplib)
        │
        ▼
  Connect Sophos VPN ───────► CLI (sccli.exe)
        │                         or
        │                    GUI Automation (PowerShell SendKeys)
        ▼
  Open http://attendance/
```

---

## 🐛 Troubleshooting

| Issue | Fix |
|-------|-----|
| `sccli.exe` not found | Switch to GUI mode during setup. |
| TOTP code invalid | Check your Base32 secret; ensure your system clock is accurate. |
| GUI automation misses fields | Avoid moving the mouse or switching windows during the brief automation sequence. |
| Config corrupted | Wipe the config inside the GUI dashboard settings or delete the `~/.sophos-auto/` folder. |

---

## 📋 Requirements

* Node.js v18+ (tested on v22)
* Windows 10/11
* Sophos Connect VPN client installed
