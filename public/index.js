// ─── DOM Elements ───
const connectBtn = document.getElementById('connectBtn');
const disconnectBtn = document.getElementById('disconnectBtn');
const setupBtn = document.getElementById('setupBtn');
const closeModalBtn = document.getElementById('closeModalBtn');
const cancelSetupBtn = document.getElementById('cancelSetupBtn');
const deleteConfigBtn = document.getElementById('deleteConfigBtn');
const copyTotpBtn = document.getElementById('copyTotpBtn');
const clearLogsBtn = document.getElementById('clearLogsBtn');

const setupModal = document.getElementById('setupModal');
const setupForm = document.getElementById('setupForm');

const statusIndicator = document.getElementById('statusIndicator');
const statusText = statusIndicator.querySelector('.status-text');
const infoUser = document.getElementById('infoUser');
const infoVpn = document.getElementById('infoVpn');
const infoMode = document.getElementById('infoMode');
const abortTip = document.getElementById('abortTip');

const totpCodeEl = document.getElementById('totpCode');
const countdownProgress = document.getElementById('countdownProgress');
const countdownText = document.getElementById('countdownText');
const logTerminal = document.getElementById('logTerminal');

// ─── Global State ───
let isConnected = false;
let isBusy = false;
let totpRemaining = 0;
let totpSecretConfigured = false;
const CIRCUMFERENCE = 282.74; // 2 * pi * 45

const urlParams = new URLSearchParams(window.location.search);
const shouldAutoconnect = urlParams.get('autoconnect') === 'true';
let hasAutoconnected = false;

// Initialize progress circle
countdownProgress.style.strokeDasharray = CIRCUMFERENCE;
countdownProgress.style.strokeDashoffset = CIRCUMFERENCE;

// ─── Logging Helpers ───
function logToTerminal(message, type = 'info') {
  const line = document.createElement('div');
  line.className = `log-line ${type}-msg`;
  
  const timestamp = new Date().toLocaleTimeString();
  line.innerText = `[${timestamp}] ${message}`;
  
  logTerminal.appendChild(line);
  logTerminal.scrollTop = logTerminal.scrollHeight;
}

// ─── API Pollers ───
async function fetchStatus() {
  if (isBusy) return; // Skip polling if actively connecting
  
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    
    // Update Connection State
    updateConnectionUI(data.connected);

    // Auto-connect check
    if (shouldAutoconnect && !hasAutoconnected) {
      hasAutoconnected = true;
      if (data.configured && !data.connected && !isBusy) {
        logToTerminal('Auto-connecting as requested...', 'system');
        startConnection();
      }
    }
    
    // Update Config Info
    if (data.configured) {
      infoUser.innerText = data.username;
      infoVpn.innerText = data.vpn_name || 'Remote Access';
      infoMode.innerText = (data.mode || 'gui').toUpperCase();
      
      // Setup Form Initial Values
      document.getElementById('username').value = data.username;
      document.getElementById('vpnName').value = data.vpn_name || 'Remote Access';
      document.getElementById('mode').value = data.mode || 'gui';
      document.getElementById('sophosPath').value = data.sophos_path || 'C:\\Program Files\\Sophos\\Connect';
      document.getElementById('mfaFormat').value = data.mfa_format || 'combined';
      document.getElementById('attendanceUrl').value = data.attendance_url || 'http://attendance/';
      
      // Update TOTP
      if (data.totp) {
        totpCodeEl.innerText = data.totp;
        totpRemaining = data.totp_remaining;
        totpSecretConfigured = true;
        copyTotpBtn.disabled = false;
        updateTotpProgress();
      } else {
        totpCodeEl.innerText = 'MANUAL';
        countdownText.innerText = '--';
        countdownProgress.style.strokeDashoffset = CIRCUMFERENCE;
        totpSecretConfigured = false;
        copyTotpBtn.disabled = true;
      }
    } else {
      infoUser.innerText = 'Not configured';
      infoVpn.innerText = 'Remote Access';
      infoMode.innerText = 'GUI';
      totpCodeEl.innerText = '------';
      countdownText.innerText = '--';
      countdownProgress.style.strokeDashoffset = CIRCUMFERENCE;
      totpSecretConfigured = false;
      copyTotpBtn.disabled = true;
      
      // Show setup modal if not configured
      showSetupModal();
    }
  } catch (e) {
    console.error('Error fetching status:', e);
  }
}

function updateConnectionUI(connected) {
  isConnected = connected;
  if (connected) {
    statusIndicator.className = 'status-indicator connected';
    statusText.innerText = 'Connected';
    connectBtn.disabled = false;
    disconnectBtn.disabled = false;
  } else {
    statusIndicator.className = 'status-indicator disconnected';
    statusText.innerText = 'Disconnected';
    connectBtn.disabled = false;
    disconnectBtn.disabled = true;
  }
}

// ─── TOTP Countdown Progress ───
function updateTotpProgress() {
  if (!totpSecretConfigured) return;
  
  countdownText.innerText = `${totpRemaining}s`;
  
  // Animate circle ring
  // Sophos Connect TOTP interval is 20s
  const offset = CIRCUMFERENCE - (CIRCUMFERENCE * (totpRemaining / 20));
  countdownProgress.style.strokeDashoffset = offset;
  
  // Color code the ring based on time left
  if (totpRemaining <= 5) {
    countdownProgress.style.stroke = 'var(--danger)';
  } else if (totpRemaining <= 10) {
    countdownProgress.style.stroke = 'var(--warning)';
  } else {
    countdownProgress.style.stroke = 'var(--accent)';
  }
}

// Tick TOTP timer locally to look responsive
setInterval(() => {
  if (totpSecretConfigured && totpRemaining > 0) {
    totpRemaining--;
    updateTotpProgress();
    
    // Request new TOTP when it expires
    if (totpRemaining === 0) {
      fetchStatus();
    }
  }
}, 1000);

// Poll server state every 10 seconds
setInterval(fetchStatus, 10000);

// ─── Connection Handlers ───
function startConnection() {
  isBusy = true;
  connectBtn.disabled = true;
  disconnectBtn.disabled = true;
  
  connectBtn.innerHTML = '<span>⏳</span> Connecting...';
  statusIndicator.className = 'status-indicator connecting';
  statusText.innerText = 'Connecting';
  
  logToTerminal('Initializing connection stream...', 'system');
  
  if (infoMode.innerText === 'GUI') {
    abortTip.classList.remove('hidden');
  }

  // Server-Sent Events to stream connection progress logs
  const eventSource = new EventSource('/api/connect-stream');
  
  eventSource.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      
      if (data.type === 'log') {
        let type = 'info';
        if (data.text.includes('✅')) type = 'success';
        else if (data.text.includes('❌')) type = 'error';
        else if (data.text.includes('⚠️')) type = 'warning';
        else if (data.text.includes('⏳')) type = 'system';
        
        logToTerminal(data.text, type);
      }
      
      if (data.type === 'done') {
        eventSource.close();
        isBusy = false;
        abortTip.classList.add('hidden');
        connectBtn.innerHTML = '<span>⚡</span> Connect & Open Attendance';
        
        if (data.success) {
          logToTerminal('🎉 VPN Connection Established Successfully!', 'success');
          updateConnectionUI(true);
        } else {
          logToTerminal('❌ VPN connection may have failed. See logs above.', 'error');
          updateConnectionUI(false);
        }
        fetchStatus();
      }
    } catch (e) {
      console.error('Error parsing SSE event:', e);
    }
  };
  
  eventSource.onerror = (err) => {
    console.error('SSE Error:', err);
    eventSource.close();
    isBusy = false;
    abortTip.classList.add('hidden');
    connectBtn.innerHTML = '<span>⚡</span> Connect & Open Attendance';
    logToTerminal('❌ Connection stream closed due to an error.', 'error');
    fetchStatus();
  };
}

async function triggerDisconnect() {
  logToTerminal('Sending disconnect signal...', 'system');
  disconnectBtn.disabled = true;
  
  try {
    const res = await fetch('/api/disconnect', { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      logToTerminal('✅ Disconnect command sent.', 'success');
    } else {
      logToTerminal('ℹ️ For GUI mode, please disconnect manually from the Sophos app.', 'warning');
    }
    fetchStatus();
  } catch (e) {
    logToTerminal(`❌ Failed to disconnect: ${e}`, 'error');
  }
}

// ─── Modal Dialog Setup ───
function showSetupModal() {
  setupModal.classList.remove('hidden');
}

function hideSetupModal() {
  setupModal.classList.add('hidden');
}

setupBtn.addEventListener('click', showSetupModal);
closeModalBtn.addEventListener('click', hideSetupModal);
cancelSetupBtn.addEventListener('click', hideSetupModal);

setupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const config = {
    username: document.getElementById('username').value.trim(),
    password: document.getElementById('password').value,
    totp_secret: document.getElementById('totpSecret').value.trim(),
    vpn_name: document.getElementById('vpnName').value.trim(),
    mode: document.getElementById('mode').value,
    sophos_path: document.getElementById('sophosPath').value.trim(),
    mfa_format: document.getElementById('mfaFormat').value,
    attendance_url: document.getElementById('attendanceUrl').value.trim()
  };
  
  try {
    const res = await fetch('/api/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config)
    });
    
    if (res.ok) {
      logToTerminal('✅ Configuration updated.', 'success');
      hideSetupModal();
      fetchStatus();
    } else {
      const err = await res.json();
      alert(`Error saving config: ${err.error}`);
    }
  } catch (e) {
    alert(`Failed to save config: ${e}`);
  }
});

deleteConfigBtn.addEventListener('click', async () => {
  if (!confirm('Are you sure you want to delete your saved configurations? You will have to re-enter your credentials.')) {
    return;
  }
  
  try {
    const res = await fetch('/api/delete-config', { method: 'POST' });
    if (res.ok) {
      logToTerminal('🗑️ Configuration deleted.', 'warning');
      hideSetupModal();
      setupForm.reset();
      fetchStatus();
    }
  } catch (e) {
    alert(`Failed to delete config: ${e}`);
  }
});

// ─── Button Listeners ───
connectBtn.addEventListener('click', startConnection);
disconnectBtn.addEventListener('click', triggerDisconnect);

copyTotpBtn.addEventListener('click', () => {
  const code = totpCodeEl.innerText;
  if (code && code !== '------' && code !== 'MANUAL') {
    navigator.clipboard.writeText(code).then(() => {
      const origText = copyTotpBtn.innerText;
      copyTotpBtn.innerText = '✅';
      setTimeout(() => copyTotpBtn.innerText = origText, 1500);
    });
  }
});

clearLogsBtn.addEventListener('click', () => {
  logTerminal.innerHTML = '<div class="log-line system-msg">[System] Logs cleared. Ready.</div>';
});

// ─── Run initial fetch ───
fetchStatus();
logToTerminal('Web UI initialized.', 'system');
