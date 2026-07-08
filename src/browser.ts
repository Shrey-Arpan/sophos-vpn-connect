import open from 'open';

export async function openAttendance(url: string = 'http://attendance/', logCallback?: (msg: string) => void): Promise<boolean> {
  const log = (msg: string) => {
    if (logCallback) {
      logCallback(msg);
    }
    console.log(msg);
  };

  log(`🌐 Opening ${url} in browser...`);

  try {
    await open(url);
    log('✅ Browser opened!');
    return true;
  } catch (e) {
    log(`❌ Failed to open browser: ${e}`);
    return false;
  }
}
