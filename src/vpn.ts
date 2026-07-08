import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as net from 'net';
import { exec, execFile } from 'child_process';
import { promisify } from 'util';

const execPromise = promisify(exec);
const execFilePromise = promisify(execFile);

export function checkSccliExists(sophosPath: string): string | null {
  const sccliPath = path.join(sophosPath, 'sccli.exe');
  if (fs.existsSync(sccliPath)) {
    return sccliPath;
  }

  const alternatives = [
    'C:\\Program Files\\Sophos\\Connect\\sccli.exe',
    'C:\\Program Files (x86)\\Sophos\\Connect\\sccli.exe',
    'C:\\Program Files\\Sophos\\Sophos SSL VPN Client\\sccli.exe',
  ];

  for (const alt of alternatives) {
    if (fs.existsSync(alt)) {
      return alt;
    }
  }
  return null;
}

export async function checkVPNConnected(sophosPath?: string, vpnName?: string): Promise<boolean> {
  // 1. Try checking via sccli
  try {
    let pathToCheck = sophosPath;
    let nameToCheck = vpnName;
    if (!pathToCheck || !nameToCheck) {
      const { loadConfig } = require('./config');
      const cfg = loadConfig();
      if (cfg) {
        pathToCheck = pathToCheck || cfg.sophos_path;
        nameToCheck = nameToCheck || cfg.vpn_name;
      }
    }

    if (pathToCheck && nameToCheck) {
      const sccli = checkSccliExists(pathToCheck);
      if (sccli) {
        const { stdout } = await execFilePromise(sccli, ['get', '-n', nameToCheck], { timeout: 5000 });
        const lines = stdout.split('\n');
        for (const line of lines) {
          if (line.toLowerCase().includes('connected')) {
            if (line.includes('1') || line.toLowerCase().includes('yes') || line.toLowerCase().includes('true')) {
              return true;
            }
          }
        }
      }
    }
  } catch (e) {
    // Ignore error
  }

  // 2. Try TCP connection to 'attendance' port 80 or 443
  for (const port of [80, 443]) {
    try {
      const connected = await new Promise<boolean>((resolve) => {
        const socket = new net.Socket();
        socket.setTimeout(2000);
        socket.on('connect', () => {
          socket.destroy();
          resolve(true);
        });
        socket.on('error', () => resolve(false));
        socket.on('timeout', () => {
          socket.destroy();
          resolve(false);
        });
        socket.connect(port, 'attendance');
      });
      if (connected) return true;
    } catch (e) {
      // Ignore
    }
  }

  // 3. Fallback to pinging 'attendance'
  try {
    await execPromise('ping -n 1 -w 2000 attendance');
    return true; // Successfully pinged
  } catch (e) {
    return false;
  }
}

export async function connectCli(
  sophosPath: string,
  vpnName: string,
  username: string,
  password: string,
  totpCode: string,
  mfaFormat: string,
  logCallback?: (msg: string) => void
): Promise<boolean> {
  const log = (msg: string) => {
    if (logCallback) logCallback(msg);
    console.log(msg);
  };

  const sccli = checkSccliExists(sophosPath);
  if (!sccli) {
    log('❌ sccli.exe not found. Switch to GUI mode in setup.');
    return false;
  }

  const authPassword = mfaFormat === 'combined' && totpCode ? `${password}${totpCode}` : password;

  log(`🔌 Connecting to VPN '${vpnName}' via CLI...`);
  log(`   Using: ${sccli}`);

  try {
    log(`   Running: sccli enable -n "${vpnName}" -u "${username}" -p ****`);
    await execFilePromise(sccli, ['enable', '-n', vpnName, '-u', username, '-p', authPassword], { timeout: 30000 });
    log('✅ VPN enable command accepted!');

    log('⏳ Waiting for VPN connection...');
    for (let i = 0; i < 30; i++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      if (await checkVPNConnected(sophosPath, vpnName)) {
        log('✅ VPN connected successfully!');
        return true;
      }
      if (i % 5 === 4) {
        log(`   Still waiting... (${i + 1}s)`);
      }
    }

    if (await checkVPNConnected(sophosPath, vpnName)) {
      log('✅ VPN connected!');
      return true;
    }

    log('⚠️  Could not verify VPN connection via ping.');
    log('   The VPN may still be connecting. Check Sophos Connect.');
    return true;
  } catch (e: any) {
    log(`❌ CLI connection failed: ${e.message || e}`);
    return false;
  }
}

export async function connectGui(
  sophosPath: string,
  vpnName: string,
  username: string,
  password: string,
  totpCode: string,
  mfaFormat: string,
  logCallback?: (msg: string) => void
): Promise<boolean> {
  const log = (msg: string) => {
    if (logCallback) logCallback(msg);
    console.log(msg);
  };

  const authPassword = mfaFormat === 'combined' && totpCode ? `${password}${totpCode}` : password;

  log('🖥️  Starting GUI automation...');
  log("   ⚠️ Don't move the mouse or focus away during automation!");

  let scguiPath = path.join(sophosPath, 'scgui.exe');
  if (!fs.existsSync(scguiPath)) {
    const candidates = [
      path.join(sophosPath, 'GUI', 'scgui.exe'),
      path.join(sophosPath, 'SophosConnect.exe'),
      path.join(sophosPath, 'Sophos Connect.exe'),
      'C:\\Program Files (x86)\\Sophos\\Connect\\GUI\\scgui.exe',
      'C:\\Program Files\\Sophos\\Connect\\GUI\\scgui.exe',
    ];
    for (const cand of candidates) {
      if (fs.existsSync(cand)) {
        scguiPath = cand;
        break;
      }
    }
  }

  log(`   Launching: ${scguiPath}`);

  const escapePsStr = (str: string) => str.replace(/"/g, '`"').replace(/\$/g, '`$');
  const escapedUser = escapePsStr(username);
  const escapedPass = escapePsStr(authPassword);
  const escapedTotp = escapePsStr(totpCode);

  const psScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName Microsoft.VisualBasic

if (-not (Get-Process "scgui" -ErrorAction SilentlyContinue)) {
    Start-Process "${scguiPath.replace(/"/g, '`"')}"
    Start-Sleep -Seconds 3
}

$wshell = New-Object -ComObject Wscript.Shell

$success = $false
for ($i = 0; $i -lt 10; $i++) {
    if ($wshell.AppActivate("Sophos Connect") -or $wshell.AppActivate("Sophos")) {
        $success = $true
        break
    }
    Start-Sleep -Milliseconds 500
}

if ($success) {
    Start-Sleep -Milliseconds 500
    $wshell.SendKeys("{ENTER}")
    Start-Sleep -Seconds 1.5
    
    $wshell.SendKeys("^a")
    Start-Sleep -Milliseconds 200
    $wshell.SendKeys("${escapedUser}")
    Start-Sleep -Milliseconds 300
    
    $wshell.SendKeys("{TAB}")
    Start-Sleep -Milliseconds 300
    $wshell.SendKeys("^a")
    Start-Sleep -Milliseconds 200
    
    Set-Clipboard -Value "${escapedPass}"
    $wshell.SendKeys("^v")
    Start-Sleep -Milliseconds 300
    
    if ("${mfaFormat}" -eq "separate" -and "${escapedTotp}" -ne "") {
        $wshell.SendKeys("{TAB}")
        Start-Sleep -Milliseconds 300
        $wshell.SendKeys("${escapedTotp}")
        Start-Sleep -Milliseconds 300
    }
    
    $wshell.SendKeys("{ENTER}")
    Set-Clipboard -Value $null
} else {
    Write-Error "Could not find Sophos window"
}
`;

  const tempScriptPath = path.join(os.tmpdir(), `sophos-vpn-connect-${Date.now()}.ps1`);
  try {
    fs.writeFileSync(tempScriptPath, psScript, 'utf8');
    log('   Executing GUI automation script...');
    await execPromise(`powershell -ExecutionPolicy Bypass -File "${tempScriptPath}"`);
  } catch (e: any) {
    log(`❌ GUI automation failed: ${e.message || e}`);
    return false;
  } finally {
    try {
      if (fs.existsSync(tempScriptPath)) {
        fs.unlinkSync(tempScriptPath);
      }
    } catch (e) {
      // Ignore
    }
  }

  log('⏳ Waiting for VPN connection...');
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    if (await checkVPNConnected(sophosPath, vpnName)) {
      log('✅ VPN connected successfully!');
      return true;
    }
    if (i % 5 === 4) {
      log(`   Still waiting... (${i + 1}s)`);
    }
  }

  log('⚠️  Could not verify VPN connection via ping.');
  log('   The VPN may still be connecting. Check Sophos Connect.');
  return true;
}

export async function disconnectVpn(
  sophosPath: string,
  vpnName: string,
  mode: string,
  logCallback?: (msg: string) => void
): Promise<boolean> {
  const log = (msg: string) => {
    if (logCallback) logCallback(msg);
    console.log(msg);
  };

  if (mode === 'cli') {
    const sccli = checkSccliExists(sophosPath);
    if (sccli) {
      log('🔌 Disconnecting VPN via CLI...');
      try {
        await execFilePromise(sccli, ['disconnect', '-n', vpnName], { timeout: 15000 });
        log('✅ VPN disconnected.');
        return true;
      } catch (e) {
        try {
          await execFilePromise(sccli, ['disable', '-n', vpnName], { timeout: 15000 });
          log('✅ VPN disconnected.');
          return true;
        } catch (err: any) {
          log(`❌ Disconnect failed: ${err.message || err}`);
          return false;
        }
      }
    }
  }

  log('ℹ️  To disconnect, use the Sophos Connect GUI directly.');
  log('   (GUI-based disconnect automation is not reliable.)');
  return false;
}

export async function connectVpn(config: any, totpCode: string, logCallback?: (msg: string) => void): Promise<boolean> {
  const log = (msg: string) => {
    if (logCallback) logCallback(msg);
    console.log(msg);
  };

  if (await checkVPNConnected()) {
    log('✅ VPN is already connected!');
    return true;
  }

  const mode = config.mode || 'gui';
  const sophosPath = config.sophos_path || 'C:\\Program Files\\Sophos\\Connect';
  const vpnName = config.vpn_name || 'Remote Access';
  const username = config.username || '';
  const password = config.password || '';
  const mfaFormat = config.mfa_format || 'combined';

  if (mode === 'cli') {
    return connectCli(sophosPath, vpnName, username, password, totpCode, mfaFormat, logCallback);
  } else {
    return connectGui(sophosPath, vpnName, username, password, totpCode, mfaFormat, logCallback);
  }
}
