# UART/Web Serial integration in frontend

This app can talk to your device either via backend (WebSocket/Serial) or directly from the browser via Web Serial.

We added a small protocol module and integration helpers. Here’s how to wire them if you want in-browser serial:

- `src/services/uartProtocol.js`
  - createPacket(cmd, payload, useLegacyChecksum?)
  - buildSettingsPacket(settings)
  - buildSwpPacket(elements)
  - parsePacket(frame)
  - toHex(bytes)
- `src/state/deviceState.js`: simple heartbeat tracking
- `src/services/serialIntegration.js`:
  - sendDeviceSettings(settings, sendRawData)
  - sendSwParameters(elements, sendRawData)
  - onSerialBytes(bytes): parse frames, update deviceState

Typical usage in a component with Web Serial:

```js
import { onSerialBytes } from './services/serialIntegration';

// Open a port
const port = await navigator.serial.requestPort();
await port.open({ baudRate: 115200 });
const writer = port.writable.getWriter();
const reader = port.readable.getReader();

async function sendRawData(bytes) {
  await writer.write(bytes);
}

// Start a read loop
(async () => {
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) onSerialBytes(value);
    }
  } finally {
    reader.releaseLock();
  }
})();

// To send SWP or SETTINGS:
import { sendSwParameters, sendDeviceSettings } from './services/serialIntegration';

await sendSwParameters([
  { symbol: 'Na', quantity: 100 },
  { symbol: 'Cl', quantity: 50 },
], sendRawData);

await sendDeviceSettings({
  freefall: 10,
  hptf: 500,
  harmonic: 0,
  duration_ms: 7000,
  feedbackEnabled: true,
  tolerance: 0.025,
  elements: [
    { symbol: 'Na ', vout_base: 3.032, frequency: 1818 },
    { symbol: 'Cl ', vout_base: 3.916, frequency: 2351 },
  ],
});
```

Notes
- Frames are [0xAA, CMD, LEN_LO, LEN_HI, payload..., CHK, 0x55].
- Checksum is XOR over (start+cmd+len+payload). Legacy checksum (without start) is accepted by the parser.
- If you continue to use the backend routes (`/api/device/...`), nothing else is required—backend framing has been migrated to the same format.
