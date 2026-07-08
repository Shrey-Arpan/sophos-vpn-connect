import prompts from 'prompts';
import { loadConfig, saveConfig, configExists, VPNConfig } from './config';
import { generateTOTP, getTimeRemaining } from './totp';
import { connectVpn, disconnectVpn, checkVPNConnected } from './vpn';
import { openAttendance } from './browser';

async function runSetup(): Promise<VPNConfig> {
  console.log('=======================================================');
  console.log('  🔧 Sophos VPN Auto-Connect — First-Time Setup');
  console.log('=======================================================');
  console.log();

  const response = await prompts([
    {
      type: 'text',
      name: 'username',
      message: 'VPN Username:',
      validate: (value: string) => (value.trim().length > 0 ? true : 'Username cannot be empty.'),
    },
    {
      type: 'password',
      name: 'password',
      message: 'VPN Password:',
      validate: (value: string) => (value.length > 0 ? true : 'Password cannot be empty.'),
    },
    {
      type: 'text',
      name: 'totp_secret',
      message: 'TOTP Secret Key (Base32) (or Enter to skip):',
      format: (val: string) => val.trim().replace(/\s+/g, '').toUpperCase(),
    },
    {
      type: 'text',
      name: 'vpn_name',
      message: 'VPN Connection Name:',
      initial: 'Remote Access',
    },
    {
      type: 'select',
      name: 'mode',
      message: 'Automation Mode:',
      choices: [
        { title: 'CLI (sccli.exe) — Recommended if available', value: 'cli' },
        { title: 'GUI Automation (SendKeys) — If CLI not available', value: 'gui' },
      ],
      initial: 0,
    },
    {
      type: 'text',
      name: 'sophos_path',
      message: 'Sophos Connect install path:',
      initial: 'C:\\Program Files\\Sophos\\Connect',
    },
    {
      type: 'select',
      name: 'mfa_format',
      message: 'MFA Format:',
      choices: [
        { title: 'Combined: password+TOTP (e.g., MyPass123456)', value: 'combined' },
        { title: 'Separate: TOTP entered in a second field', value: 'separate' },
      ],
      initial: 0,
    },
    {
      type: 'text',
      name: 'attendance_url',
      message: 'Attendance URL:',
      initial: 'http://attendance/',
    },
  ], {
    onCancel: () => {
      console.log('❌ Setup cancelled.');
      process.exit(1);
    }
  });

  const config: VPNConfig = {
    username: response.username,
    password: response.password,
    totp_secret: response.totp_secret,
    vpn_name: response.vpn_name,
    mode: response.mode,
    sophos_path: response.sophos_path,
    mfa_format: response.mfa_format,
    attendance_url: response.attendance_url,
  };

  saveConfig(config);
  console.log();
  console.log('  ✅ Setup complete! Run the tool to connect.');
  console.log();
  return config;
}

async function promptTotpManual(): Promise<string> {
  console.log();
  const response = await prompts({
    type: 'text',
    name: 'code',
    message: '🔑 Enter your 6-digit TOTP code:',
    validate: (value: string) => (value.length === 6 && /^\d+$/.test(value) ? true : 'TOTP code should be 6 digits.'),
  });
  return response.code;
}

async function main() {
  const args = process.argv.slice(2);
  const isSetup = args.includes('--setup');
  const isDisconnect = args.includes('--disconnect');
  const isStatus = args.includes('--status');
  const isGuiLaunch = args.includes('--gui');
  const noBrowser = args.includes('--no-browser');

  if (isSetup) {
    await runSetup();
    return;
  }

  if (isStatus) {
    const isConnected = await checkVPNConnected();
    if (isConnected) {
      console.log('✅ VPN is connected.');
    } else {
      console.log('❌ VPN is not connected.');
    }
    return;
  }

  if (isDisconnect) {
    const config = loadConfig();
    if (!config) {
      console.log('❌ No configuration found. Run: npm start -- --setup');
      return;
    }
    await disconnectVpn(config.sophos_path || '', config.vpn_name || '', config.mode || 'gui');
    return;
  }

  if (isGuiLaunch) {
    console.log('🌐 Starting local Web GUI dashboard...');
    // We run server.ts using dynamic import or let the command line launcher run `npm run gui`
    // Since we will build server.ts, let's start it:
    require('./server');
    return;
  }

  console.log();
  console.log('  🚀 Sophos VPN Auto-Connect');
  console.log('  ' + '─'.repeat(40));
  console.log();

  let config: VPNConfig | null = null;
  if (!configExists()) {
    console.log('  ⚠️  No configuration found. Running setup...');
    console.log();
    config = await runSetup();
  } else {
    config = loadConfig();
    if (!config) {
      process.exit(1);
    }
  }

  console.log(`  👤 User: ${config.username}`);
  console.log(`  🔌 VPN:  ${config.vpn_name}`);
  console.log(`  🔧 Mode: ${config.mode?.toUpperCase()}`);
  console.log();

  let totpCode = '';
  const totpSecret = config.totp_secret || '';
  if (totpSecret) {
    totpCode = generateTOTP(totpSecret);
    let remaining = getTimeRemaining();
    console.log(`  🔑 TOTP: ${totpCode} (expires in ${remaining}s)`);

    if (remaining < 5) {
      console.log(`  ⏳ TOTP expiring soon, waiting for fresh code...`);
      await new Promise((resolve) => setTimeout(resolve, (remaining + 1) * 1000));
      totpCode = generateTOTP(totpSecret);
      remaining = getTimeRemaining();
      console.log(`  🔑 New TOTP: ${totpCode} (expires in ${remaining}s)`);
    }
  } else {
    console.log('  ℹ️  No TOTP secret configured.');
    totpCode = await promptTotpManual();
  }

  console.log();
  const success = await connectVpn(config, totpCode);

  if (!success) {
    console.log();
    console.log('  ❌ VPN connection may have failed.');
    console.log('  Try connecting manually and run: npm run cli -- --status');
    process.exit(1);
  }

  if (!noBrowser) {
    console.log();
    await new Promise((resolve) => setTimeout(resolve, 2000)); // Brief pause for VPN
    await openAttendance(config.attendance_url || 'http://attendance/');
  }

  console.log();
  console.log('  ✅ All done! Happy attendance! 🎉');
  console.log();
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Unhandled CLI Error:', err);
  });
}
