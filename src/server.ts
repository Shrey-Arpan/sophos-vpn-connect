import express from 'express';
import * as path from 'path';
import cors from 'cors';
import open from 'open';
import { loadConfig, saveConfig, configExists, deleteConfig } from './config';
import { generateTOTP, getTimeRemaining } from './totp';
import { connectVpn, disconnectVpn, checkVPNConnected } from './vpn';
import { openAttendance } from './browser';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// ─── API Routes ───

// Get status and config information
app.get('/api/status', async (req, res) => {
  const configured = configExists();
  const config = loadConfig();
  const connected = await checkVPNConnected();

  let totp = null;
  let totp_remaining = 0;

  if (config && config.totp_secret) {
    try {
      totp = generateTOTP(config.totp_secret);
      totp_remaining = getTimeRemaining();
    } catch (e) {
      // Ignore
    }
  }

  res.json({
    configured,
    connected,
    username: config?.username || null,
    vpn_name: config?.vpn_name || null,
    mode: config?.mode || null,
    mfa_format: config?.mfa_format || null,
    sophos_path: config?.sophos_path || null,
    attendance_url: config?.attendance_url || null,
    totp,
    totp_remaining,
  });
});

// Save configuration
app.post('/api/setup', (req, res) => {
  try {
    const config = req.body;
    if (!config.username || !config.password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }
    saveConfig(config);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'Failed to save config' });
  }
});

// Delete configuration
app.post('/api/delete-config', (req, res) => {
  try {
    deleteConfig();
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'Failed to delete config' });
  }
});

// Stream real-time logs of the connection process using Server-Sent Events (SSE)
app.get('/api/connect-stream', async (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });

  const send = (data: any) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  const log = (msg: string) => {
    send({ type: 'log', text: msg });
  };

  log('🚀 Starting connection flow...');
  const config = loadConfig();
  if (!config) {
    log('❌ Error: No configuration found. Please run setup first.');
    send({ type: 'done', success: false });
    res.end();
    return;
  }

  try {
    let totpCode = '';
    if (config.totp_secret) {
      let remaining = getTimeRemaining();
      totpCode = generateTOTP(config.totp_secret);
      log(`🔑 Generated TOTP: ${totpCode} (expires in ${remaining}s)`);

      if (remaining < 5) {
        log(`⏳ TOTP expiring soon, waiting for fresh token...`);
        await new Promise((resolve) => setTimeout(resolve, (remaining + 1) * 1000));
        totpCode = generateTOTP(config.totp_secret);
        remaining = getTimeRemaining();
        log(`🔑 Generated new TOTP: ${totpCode} (expires in ${remaining}s)`);
      }
    } else {
      log('ℹ️ No TOTP secret configured. You will need to enter it manually in Sophos.');
    }

    const success = await connectVpn(config, totpCode, log);
    if (success) {
      log('🌐 Opening attendance portal...');
      await new Promise((resolve) => setTimeout(resolve, 2000));
      await openAttendance(config.attendance_url || 'http://attendance/', log);
      send({ type: 'done', success: true });
    } else {
      log('❌ Connection may have failed.');
      send({ type: 'done', success: false });
    }
  } catch (e: any) {
    log(`❌ Connection error: ${e.message || e}`);
    send({ type: 'done', success: false });
  } finally {
    res.end();
  }
});

// Trigger Disconnection
app.post('/api/disconnect', async (req, res) => {
  const config = loadConfig();
  if (!config) {
    return res.status(400).json({ error: 'No configuration found' });
  }
  try {
    const success = await disconnectVpn(
      config.sophos_path || '',
      config.vpn_name || '',
      config.mode || 'gui'
    );
    res.json({ success });
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'Failed to disconnect' });
  }
});

// Fallback to serving the HTML dashboard
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

app.listen(PORT, async () => {
  console.log(`=================================================`);
  console.log(`  🌐 Sophos VPN Auto-Connect Server Running`);
  console.log(`     Access GUI at: http://localhost:${PORT}`);
  console.log(`=================================================`);
  
  try {
    await open(`http://localhost:${PORT}?autoconnect=true`);
  } catch (e) {
    console.error('Failed to open browser automatically:', e);
  }
});
