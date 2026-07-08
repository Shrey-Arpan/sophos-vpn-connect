import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';

const CONFIG_DIR = path.join(os.homedir(), '.sophos-auto');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.enc');
const KEY_FILE = path.join(CONFIG_DIR, '.key');

export interface VPNConfig {
  username: string;
  password?: string;
  totp_secret?: string;
  vpn_name?: string;
  mode?: 'cli' | 'gui';
  sophos_path?: string;
  mfa_format?: 'combined' | 'separate';
  attendance_url?: string;
}

class Fernet {
  private signingKey: Buffer;
  private encryptionKey: Buffer;

  constructor(base64Key: string) {
    // Normalise base64url to base64
    const normalBase64 = base64Key.replace(/-/g, '+').replace(/_/g, '/');
    const keyBuffer = Buffer.from(normalBase64, 'base64');
    if (keyBuffer.length !== 32) {
      throw new Error('Fernet key must be 32 bytes');
    }
    this.signingKey = keyBuffer.subarray(0, 16);
    this.encryptionKey = keyBuffer.subarray(16, 32);
  }

  encrypt(plaintext: string): Buffer {
    const version = Buffer.from([0x80]);
    const timestamp = Buffer.alloc(8);
    timestamp.writeBigInt64BE(BigInt(Math.floor(Date.now() / 1000)));
    
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-128-cbc', this.encryptionKey, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    
    const hmacData = Buffer.concat([version, timestamp, iv, ciphertext]);
    const hmac = crypto.createHmac('sha256', this.signingKey).update(hmacData).digest();
    
    const rawToken = Buffer.concat([version, timestamp, iv, ciphertext, hmac]);
    const base64urlToken = rawToken.toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
    return Buffer.from(base64urlToken);
  }

  decrypt(tokenBuffer: Buffer): string {
    const tokenStr = tokenBuffer.toString('utf8').trim();
    // Normalise base64url to base64
    const normalBase64 = tokenStr.replace(/-/g, '+').replace(/_/g, '/');
    const token = Buffer.from(normalBase64, 'base64');

    if (token.length < 73) { // Minimum length for 0-length cipher block is 1+8+16+16(pad)+32 = 73
      throw new Error('Fernet token is too short');
    }
    
    const version = token[0];
    if (version !== 0x80) {
      throw new Error('Invalid Fernet version');
    }
    
    const iv = token.subarray(9, 25);
    const ciphertext = token.subarray(25, token.length - 32);
    const receivedHmac = token.subarray(token.length - 32);
    
    // Verify HMAC
    const hmacData = token.subarray(0, token.length - 32);
    const computedHmac = crypto.createHmac('sha256', this.signingKey).update(hmacData).digest();
    
    if (!crypto.timingSafeEqual(receivedHmac, computedHmac)) {
      throw new Error('Fernet HMAC verification failed');
    }
    
    const decipher = crypto.createDecipheriv('aes-128-cbc', this.encryptionKey, iv);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    
    return plaintext.toString('utf8');
  }
}

function getOrCreateKey(): Buffer {
  if (fs.existsSync(KEY_FILE)) {
    return fs.readFileSync(KEY_FILE);
  }

  const salt = crypto.randomBytes(16);
  // Replicate machine ID generation: f"{os.getlogin()}@{os.environ.get('COMPUTERNAME', 'unknown')}"
  const username = process.env.USERNAME || process.env.USER || 'unknown';
  const computername = process.env.COMPUTERNAME || 'unknown';
  const machineId = `${username}@${computername}`;
  
  // Derivation matching Python's hashlib.pbkdf2_hmac("sha256", machine_id.encode(), salt, 100_000)
  const rawKey = crypto.pbkdf2Sync(machineId, salt, 100000, 32, 'sha256');
  
  // Base64URL encode matching Python's base64.urlsafe_b64encode
  // base64url is url-safe base64 without padding (which matches urlsafe_b64encode behavior in python if we strip '=' or let Node handle it)
  // Actually, Python's urlsafe_b64encode retains padding (44 characters). Node's base64url strips padding.
  // To match Python, we should do normal base64 encoding and replace + with - and / with _, which leaves the '=' padding.
  const base64Key = rawKey.toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
  
  const fileContent = Buffer.concat([salt, Buffer.from(base64Key)]);
  
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }
  
  fs.writeFileSync(KEY_FILE, fileContent);
  
  // Hide key file on Windows if possible
  if (process.platform === 'win32') {
    try {
      const { execSync } = require('child_process');
      execSync(`attrib +h "${KEY_FILE}"`);
    } catch (e) {
      // Ignore errors hiding file
    }
  }
  
  return fileContent;
}

function getFernet(): Fernet {
  const data = getOrCreateKey();
  const keyPart = data.subarray(16).toString(); // Skip 16-byte salt prefix, convert rest to string
  return new Fernet(keyPart);
}

export function saveConfig(config: VPNConfig): void {
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }
  
  const fernet = getFernet();
  const jsonStr = JSON.stringify(config);
  const encrypted = fernet.encrypt(jsonStr);
  
  fs.writeFileSync(CONFIG_FILE, encrypted);
  console.log(`✅ Configuration saved to ${CONFIG_FILE}`);
}

export function loadConfig(): VPNConfig | null {
  if (!fs.existsSync(CONFIG_FILE)) {
    return null;
  }
  
  try {
    const fernet = getFernet();
    const encryptedData = fs.readFileSync(CONFIG_FILE);
    const decryptedStr = fernet.decrypt(encryptedData);
    return JSON.parse(decryptedStr);
  } catch (e) {
    console.error(`❌ Failed to load config: ${e}`);
    console.error(`   Run setup again to reconfigure.`);
    return null;
  }
}

export function configExists(): boolean {
  return fs.existsSync(CONFIG_FILE);
}

export function deleteConfig(): void {
  if (fs.existsSync(CONFIG_FILE)) {
    fs.unlinkSync(CONFIG_FILE);
    console.log('🗑️  Configuration deleted.');
  }
  if (fs.existsSync(KEY_FILE)) {
    fs.unlinkSync(KEY_FILE);
  }
}
