// Integration helper for Web Serial + protocol module.
// Assumes an existing sendRawData(Uint8Array) is available in the app layer.

import { buildSettingsPacket, buildSwpPacket, parsePacket, toHex } from './uartProtocol';
import { receivedHeartbeat } from '../state/deviceState';

export let debugMode = true;

export function logTx(pkt) { if (debugMode) console.debug('[TX]', toHex(pkt)); }
export function logRx(pkt) { if (debugMode) console.debug('[RX]', toHex(pkt)); }

/**
 * Send device settings using the new protocol.
 * @param {DeviceSettings} settings
 * @param {(data:Uint8Array)=>Promise<void>|void} sendRawData
 */
export async function sendDeviceSettings(settings, sendRawData) {
  const pkt = buildSettingsPacket(settings);
  logTx(pkt);
  await sendRawData(pkt);
}

/**
 * Send SW parameters (continuous test start / seamless switch).
 * @param {SwpElement[]} elements
 * @param {(data:Uint8Array)=>Promise<void>|void} sendRawData
 */
export async function sendSwParameters(elements, sendRawData) {
  const pkt = buildSwpPacket(elements);
  logTx(pkt);
  await sendRawData(pkt);
}

/**
 * Handle bytes from Web Serial. Call this from your reader loop.
 * Will detect heartbeats and update device state.
 * @param {Uint8Array} bytes
 */
export function onSerialBytes(bytes) {
  try {
    logRx(bytes);
    const { cmd } = parsePacket(bytes, { requireStart: true, acceptLegacyChecksum: true });
    if (cmd === 0x01) { // heartbeat
      receivedHeartbeat('serial');
    }
  } catch (e) {
    console.warn('Parse failed', e);
  }
}
