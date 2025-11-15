// Setup serial port and attach data handler directly (no circular dependency)
function setupSerial(io, portPath, baudRate = 115200) {
  if (!portPath) {
    console.warn('No serial port path provided. Skipping serial setup.');
    return;
  }
  const { SerialPort } = require('serialport');
  const SerialPortClass = require('serialport').SerialPort;
  const fallbackEnv = process.env.SERIAL_FALLBACK_BAUDS || '9600,57600,38400,19200';
  const fallbackBauds = Array.from(new Set([baudRate, ...fallbackEnv.split(',').map(s => parseInt(s.trim(), 10)).filter(Boolean)]));

  let currentPort = null;
  let attemptIndex = 0;

  const { processFeedbackBuffer, setSerialPort } = require('./deviceComm');
  let uartFeedbackBuffer = Buffer.alloc(0);

  const attachHandlers = (port, usingBaud) => {
    // Expose this port to deviceComm for outbound writes
    try { setSerialPort(port); } catch {}
    port.on('open', () => {
      console.log(`[SERIAL][OPEN] Serial port opened: ${portPath} @ ${usingBaud}`);
      io.emit('device-status', {
        online: true,
        via: 'serial',
        status: 'serial_connected',
        baud: usingBaud,
        timestamp: new Date().toISOString()
      });
    });
    port.on('error', (err) => {
      console.error('[SERIAL][ERROR] Serial port error:', err.message);
      io.emit('device-error', `serial-error: ${err.message}`);
      // If we failed to set baud, try fallbacks once, creating a new port with next baud
      const isBaudErr = /baud|custom baud/i.test(err.message || '');
      if (isBaudErr && attemptIndex + 1 < fallbackBauds.length) {
        const nextBaud = fallbackBauds[++attemptIndex];
        console.warn(`[SERIAL][RETRY] Retrying open with fallback baud ${nextBaud}`);
        try {
          // Best effort cleanup of previous port listeners
          try { port.removeAllListeners('data'); } catch {}
          try { port.removeAllListeners('open'); } catch {}
          try { port.removeAllListeners('error'); } catch {}
          try { port.close(() => {}); } catch {}
        } catch {}
        try { setSerialPort(null); } catch {}
        createPort(nextBaud);
      }
    });
    port.on('data', (data) => {
      console.log('[SERIAL][RECEIVED] Data event fired! Raw buffer:', data, 'Hex:', data.toString('hex'), 'Length:', data.length);
      uartFeedbackBuffer = Buffer.concat([uartFeedbackBuffer, data]);
      console.log('[SERIAL][BUFFER]', uartFeedbackBuffer.toString('hex'), 'len:', uartFeedbackBuffer.length);
      uartFeedbackBuffer = processFeedbackBuffer(uartFeedbackBuffer, (payload) => {
        console.log('[SERIAL][PARSED PAYLOAD]', payload.toString('hex'), 'len:', payload.length);
        if (io) io.emit('feedback-info', payload);
      });
    });
  };

  const createPort = (usingBaud) => {
    console.log('[SERIAL][INIT] Creating SerialPort instance:', portPath, 'Baud:', usingBaud);
    currentPort = new SerialPortClass({
      path: portPath,
      baudRate: usingBaud,
      autoOpen: true
    });
    try { setSerialPort(currentPort); } catch {}
    attachHandlers(currentPort, usingBaud);
  };

  // Start with the primary baud and fallback list
  createPort(fallbackBauds[0]);
}

module.exports = { setupSerial };
