// Minimal device state manager (framework-agnostic).
// Integrate with your framework's store (Redux/Context/Vuex) by adapting these functions.

export const DeviceStatus = Object.freeze({
  Disconnected: 'Disconnected',
  Idle: 'Idle',
  Running_Restored: 'Running_Restored',
  Running_Commanded: 'Running_Commanded',
});

const state = {
  status: DeviceStatus.Disconnected,
  lastHeartbeat: null,
};

const listeners = new Set();
function notify() { listeners.forEach(fn => fn({ ...state })); }

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function getState() { return { ...state }; }

export function setDeviceStatus(status) {
  state.status = status;
  notify();
}

export function receivedHeartbeat(origin = 'unknown') {
  state.lastHeartbeat = Date.now();
  // If we were disconnected, move to Idle by default
  if (state.status === DeviceStatus.Disconnected) {
    state.status = DeviceStatus.Idle;
  }
  notify();
}

let timeoutId = null;
export function startConnectionWatchdog(ms = 5000) {
  if (timeoutId) clearInterval(timeoutId);
  timeoutId = setInterval(() => {
    if (!state.lastHeartbeat) return;
    if (Date.now() - state.lastHeartbeat > ms) {
      state.status = DeviceStatus.Disconnected;
      notify();
    }
  }, 1000);
}

// Example parse of heartbeat packet (customize as needed)
export function handleIncomingPacket(pkt) {
  // Expect Uint8Array: [AA, CMD, LEN_LO, LEN_HI, ..., CHK, 55]
  if (!(pkt instanceof Uint8Array) || pkt.length < 6) return;
  const CMD = pkt[1];
  // Suppose heartbeat CMD is 0x01
  if (CMD === 0x01) {
    receivedHeartbeat('uart');
  }
}
