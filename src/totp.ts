import { authenticator } from 'otplib';

const TOTP_INTERVAL = 20;
const TIME_DRIFT_OFFSET_MS = 20 * 1000; // 20 seconds drift offset

// Configure otplib for Sophos TOTP (20 second interval)
authenticator.options = {
  step: TOTP_INTERVAL,
  timestamp: () => Date.now() + TIME_DRIFT_OFFSET_MS,
};

export function generateTOTP(secret: string): string {
  if (!secret) {
    return '';
  }
  try {
    // Strip spaces
    const cleanSecret = secret.replace(/\s+/g, '').toUpperCase();
    return authenticator.generate(cleanSecret);
  } catch (e) {
    console.error(`❌ Failed to generate TOTP: ${e}`);
    console.error(`   Check that your TOTP secret is a valid Base32 string.`);
    return '';
  }
}

export function getTimeRemaining(): number {
  const adjustedTime = Math.floor((Date.now() + TIME_DRIFT_OFFSET_MS) / 1000);
  return TOTP_INTERVAL - (adjustedTime % TOTP_INTERVAL);
}

export function verifyTOTP(secret: string, code: string): boolean {
  if (!secret || !code) {
    return false;
  }
  try {
    const cleanSecret = secret.replace(/\s+/g, '').toUpperCase();
    return authenticator.check(code, cleanSecret);
  } catch (e) {
    return false;
  }
}
