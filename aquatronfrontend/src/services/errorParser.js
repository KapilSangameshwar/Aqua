// Parses textual error messages from the device and maps to user-friendly text.

export function parseErrorText(text) {
  const lower = text.toLowerCase();
  if (lower.includes('flash: failed to load settings')) {
    return 'Device failed to load settings from flash. Please resend settings.';
  }
  if (lower.includes('length mismatch')) {
    return 'Packet length mismatch detected. Ensure the app is using the new 2-byte length protocol.';
  }
  if (lower.includes('checksum')) {
    return 'Checksum error reported by device.';
  }
  return null;
}
