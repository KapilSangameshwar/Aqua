/*
  UART Protocol module for Aquatron frontend.
  Handles packet construction for new firmware (2-byte length, XOR checksum),
  plus builders for CMD_SET_DEVICE_SETTINGS and CMD_SEND_SW_PARAMETERS.

  This module is framework-agnostic and can be used in React/Vue/etc.
*/

/**
 * Protocol constants
 */
export const START_BYTE = 0xAA;
export const END_BYTE = 0x55;
export const CMD_SEND_SW_PARAMETERS = 0x04;
export const CMD_SET_DEVICE_SETTINGS = 0x06;

/**
 * @typedef {object} DeviceElement
 * @property {string} symbol - 3-character string
 * @property {number} vout_base - float32
 * @property {number} frequency - uint32
 *
 * @typedef {object} DeviceSettings
 * @property {number} freefall - uint16
 * @property {number} hptf - uint16
 * @property {number} harmonic - uint8
 * @property {number} duration_ms - uint16
 * @property {boolean} feedbackEnabled
 * @property {number} tolerance - A float value like 0.025
 * @property {DeviceElement[]} elements
 */

/**
 * @typedef {object} SwpElement
 * @property {string} symbol - 2-character string
 * @property {number} quantity - uint16
 */

/**
 * Compute XOR checksum.
 * If useLegacyChecksum=false, XOR includes the start byte as per new standard.
 * Otherwise, excludes start byte for legacy mode.
 * @param {Uint8Array} frameUpToPayload - frame bytes up to, and including, payload
 * @param {boolean} useLegacyChecksum
 */
function computeChecksum(frameUpToPayload, useLegacyChecksum) {
  let chk = 0;
  const startIdx = useLegacyChecksum ? 1 : 0;
  for (let i = startIdx; i < frameUpToPayload.length; i++) {
    chk ^= frameUpToPayload[i];
  }
  return chk & 0xFF;
}

/**
 * Create a UART packet frame.
 * Frame: [0xAA, CMD, LEN_LO, LEN_HI, payload..., CHECKSUM, 0x55]
 * @param {number} command - 0..255
 * @param {Uint8Array} payload
 * @param {boolean} [useLegacyChecksum=false]
 * @returns {Uint8Array}
 */
export function createPacket(command, payload, useLegacyChecksum = false) {
  if (!Number.isInteger(command) || command < 0 || command > 0xFF) {
    throw new TypeError("command must be a single byte (0..255)");
  }
  if (!(payload instanceof Uint8Array)) {
    throw new TypeError("payload must be a Uint8Array");
  }

  const len = payload.length;
  const frame = new Uint8Array(1 + 1 + 2 + len + 1 + 1);
  const dv = new DataView(frame.buffer);
  let o = 0;
  dv.setUint8(o++, START_BYTE);
  dv.setUint8(o++, command);
  dv.setUint16(o, len, true); o += 2; // little endian length
  frame.set(payload, o); o += len;

  // checksum over (START? + CMD + LEN + payload)
  const checksum = computeChecksum(frame.subarray(0, o), useLegacyChecksum);
  dv.setUint8(o++, checksum);
  dv.setUint8(o++, END_BYTE);
  return frame;
}

/**
 * Parse a single framed packet [AA, CMD, LEN_LO, LEN_HI, payload..., CHK, 55].
 * Accepts either checksum mode (with or without START byte) by default.
 * @param {Uint8Array} bytes
 * @param {{requireStart?: boolean, acceptLegacyChecksum?: boolean}} [options]
 * @returns {{cmd:number, payload:Uint8Array, checksum:number}}
 */
export function parsePacket(bytes, options = {}) {
  const { requireStart = true, acceptLegacyChecksum = true } = options;
  if (!(bytes instanceof Uint8Array)) throw new TypeError('bytes must be Uint8Array');
  if (bytes.length < 6) throw new RangeError('frame too short');

  const start = bytes[0];
  const end = bytes[bytes.length - 1];
  if (requireStart && start !== START_BYTE) throw new Error('invalid start byte');
  if (end !== END_BYTE) throw new Error('invalid end byte');

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const cmd = dv.getUint8(1);
  const len = dv.getUint16(2, true);
  const payloadStart = 4;
  const payloadEnd = payloadStart + len;
  if (payloadEnd + 1 > bytes.length - 1) throw new Error('length exceeds frame size');
  const payload = bytes.subarray(payloadStart, payloadEnd);
  const checksum = bytes[payloadEnd];

  // Validate checksum with both modes if allowed
  const segment = bytes.subarray(0, payloadEnd); // up to end of payload
  const chkNew = computeChecksum(segment, false);
  const chkLegacy = computeChecksum(segment, true);
  const ok = checksum === chkNew || (acceptLegacyChecksum && checksum === chkLegacy);
  if (!ok) throw new Error('checksum mismatch');

  return { cmd, payload, checksum };
}

/**
 * Build payload for CMD_SET_DEVICE_SETTINGS and return framed packet.
 * @param {DeviceSettings} settings
 * @returns {Uint8Array}
 */
export function buildSettingsPacket(settings) {
  // Validate settings object
  if (typeof settings !== 'object' || settings == null) throw new TypeError('settings must be an object');
  const {
    freefall, hptf, harmonic, duration_ms, feedbackEnabled, tolerance, elements
  } = settings;

  if (!Number.isInteger(freefall) || freefall < 0 || freefall > 0xFFFF) throw new TypeError('freefall must be uint16');
  if (!Number.isInteger(hptf) || hptf < 0 || hptf > 0xFFFF) throw new TypeError('hptf must be uint16');
  if (!Number.isInteger(harmonic) || harmonic < 0 || harmonic > 0xFF) throw new TypeError('harmonic must be uint8');
  if (!Number.isInteger(duration_ms) || duration_ms < 0 || duration_ms > 0xFFFF) throw new TypeError('duration_ms must be uint16');
  if (typeof feedbackEnabled !== 'boolean') throw new TypeError('feedbackEnabled must be boolean');
  if (typeof tolerance !== 'number' || !Number.isFinite(tolerance) || tolerance < 0 || tolerance > 1) throw new TypeError('tolerance must be a finite number between 0 and 1');
  if (!Array.isArray(elements)) throw new TypeError('elements must be an array');
  if (elements.length > 255) throw new RangeError('elements length must be < 256');

  // Header 10 bytes: freefall(2), hptf(2), feedbackEnabled(1), tolerance(1 scaled 0-255), harmonic(1), duration_ms(2), count(1)
  const header = new ArrayBuffer(10);
  const hdv = new DataView(header);
  hdv.setUint16(0, freefall, true);
  hdv.setUint16(2, hptf, true);
  hdv.setUint8(4, feedbackEnabled ? 1 : 0);
  hdv.setUint8(5, Math.max(0, Math.min(255, Math.round(tolerance * 1000))));
  hdv.setUint8(6, harmonic);
  hdv.setUint16(7, duration_ms, true);
  hdv.setUint8(9, elements.length);

  const elementSize = 3 + 4 + 4; // symbol(3) + float32 + uint32
  const tableAb = new ArrayBuffer(elements.length * elementSize);
  const table = new Uint8Array(tableAb);
  const tdv = new DataView(tableAb);

  elements.forEach((el, i) => {
    if (typeof el !== 'object' || el == null) throw new TypeError(`element[${i}] must be object`);
    const { symbol, vout_base, frequency } = el;
    if (typeof symbol !== 'string' || symbol.length !== 3) throw new TypeError(`element[${i}].symbol must be 3 chars`);
    if (typeof vout_base !== 'number' || !Number.isFinite(vout_base)) throw new TypeError(`element[${i}].vout_base must be number`);
    if (!Number.isInteger(frequency) || frequency < 0 || frequency > 0xFFFFFFFF) throw new TypeError(`element[${i}].frequency must be uint32`);

    const base = i * elementSize;
    for (let j = 0; j < 3; j++) table[base + j] = symbol.charCodeAt(j) & 0x7F;
    tdv.setFloat32(base + 3, vout_base, true);
    tdv.setUint32(base + 7, frequency, true);
  });

  const payload = new Uint8Array(10 + table.byteLength);
  payload.set(new Uint8Array(header), 0);
  payload.set(table, 10);

  return createPacket(CMD_SET_DEVICE_SETTINGS, payload);
}

/**
 * Build payload for CMD_SEND_SW_PARAMETERS and return framed packet.
 * @param {SwpElement[]} swpElements
 * @returns {Uint8Array}
 */
export function buildSwpPacket(swpElements) {
  if (!Array.isArray(swpElements)) throw new TypeError('swpElements must be an array');

  const valid = swpElements.map((el, i) => {
    if (!el || typeof el !== 'object') throw new TypeError(`swpElements[${i}] must be object`);
    const { symbol, quantity } = el;
    if (typeof symbol !== 'string' || symbol.length !== 2) throw new TypeError(`swpElements[${i}].symbol must be 2 chars`);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 0xFFFF) throw new RangeError(`swpElements[${i}].quantity must be uint16 > 0`);
    return { symbol, quantity };
  });

  const payload = new Uint8Array(1 + valid.length * 4);
  const dv = new DataView(payload.buffer);
  dv.setUint8(0, valid.length);
  valid.forEach((el, i) => {
    const base = 1 + i * 4;
    payload[base + 0] = el.symbol.charCodeAt(0) & 0x7F;
    payload[base + 1] = el.symbol.charCodeAt(1) & 0x7F;
    dv.setUint16(base + 2, el.quantity, true);
  });

  return createPacket(CMD_SEND_SW_PARAMETERS, payload);
}

/**
 * Optional helper: pretty-print a packet as hex string for logging.
 * @param {Uint8Array} bytes
 */
export function toHex(bytes) {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join(' ');
}
