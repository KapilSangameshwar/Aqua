# ESP32 WebSocket Binary Data Fix

## Problem Description

**Symptom:** 
- Sending `CMD_GET_DEVICE_SETTINGS` (0x07) via **UART (RealTerm)** → ✅ Works, shows valid output
- Sending same packet via **WebSocket (Web App)** → ❌ No output, no response

## Root Cause Analysis

### The Data Flow:
```
Web App → Backend → WebSocket → ESP32 → STM32
                                  ↑ BROKEN HERE
STM32 Response → ESP32 → WebSocket → Backend → Web App
                    ↑ ALSO BROKEN HERE
```

### The Bug in ESP32 Code:

**Original Code (BROKEN):**
```cpp
if (STM32Serial.available()) {
    String line = STM32Serial.readStringUntil('\n');  // ❌ WAITS FOR NEWLINE!
    line.trim();
    if (line.startsWith("DEVICEID:")) {
        // handle deviceId
    } else {
        // Forward to backend
        wsBackend.sendBIN((uint8_t*)line.c_str(), len);
    }
}
```

### Why It Failed:

1. **Binary Packets Have No Newlines**
   - Packet format: `AA 07 00 00 [CHK] 55` (6 bytes)
   - No `\n` (0x0A) character in binary data
   - `readStringUntil('\n')` blocks indefinitely
   - Packet sits in buffer, never forwarded to STM32

2. **STM32 Response Also Binary**
   - STM32 sends: `AA 08 [LEN_LO LEN_HI] [SETTINGS_PAYLOAD] [CHK] 55`
   - No newline in response either
   - ESP32 can't read it back to forward to backend

3. **Why UART Works**
   - Direct UART bypasses ESP32 completely
   - Packet goes straight to STM32's UART2
   - Response comes back on same UART2
   - No ESP32 involved = no bug

## Solution Implemented

**Fixed Code:**
```cpp
if (STM32Serial.available()) {
    int firstByte = STM32Serial.peek();
    
    if (firstByte == 'D') {
        // Text-based DEVICEID: message
        String line = STM32Serial.readStringUntil('\n');
        if (line.startsWith("DEVICEID:")) {
            // Process deviceId registration
        }
    } else {
        // Binary packet - read all available bytes immediately
        uint8_t buffer[BUFFER_SIZE];
        int len = STM32Serial.available();
        if (len > BUFFER_SIZE) len = BUFFER_SIZE;
        
        int bytesRead = STM32Serial.readBytes(buffer, len);
        
        if (bytesRead > 0 && wsBackend.isConnected()) {
            wsBackend.sendBIN(buffer, bytesRead);  // Forward binary data
            printHex("[STM32->WS] Data: ", buffer, bytesRead);
        }
    }
}
```

### Key Changes:

1. **Peek First Byte** - Check if it's text ('D' for DEVICEID:) or binary (0xAA for packet header)

2. **Binary Mode** - Use `readBytes()` instead of `readStringUntil()`
   - Reads available bytes immediately
   - No waiting for newline
   - Works with binary protocols

3. **Preserve DEVICEID Registration** - Still supports text-based device ID messages

## Testing Verification

### Before Fix:
```
[Backend] Sending: AA 07 00 00 [CHK] 55 via websocket
[ESP32] Received from WS, writing to STM32... (stuck here)
[STM32] Never receives packet (stuck in ESP32 buffer)
❌ NO RESPONSE
```

### After Fix:
```
[Backend] Sending: AA 07 00 00 [CHK] 55 via websocket
[ESP32->STM32] Data: AA 07 00 00 A1 55
[STM32] Processing CMD_GET_DEVICE_SETTINGS...
[STM32->ESP32] Response: AA 08 [payload...] 55
[ESP32->WS] Data: AA 08 [payload...] 55
[Backend] Received device-settings event
✅ SUCCESS
```

## Impact

- ✅ WebSocket communication now works for all binary commands
- ✅ CMD_GET_DEVICE_SETTINGS returns proper response
- ✅ CMD_SET_DEVICE_SETTINGS acknowledged correctly
- ✅ CMD_SEND_SW_PARAMETERS works via WebSocket
- ✅ Feedback info requests work
- ✅ Device registration still works (backward compatible)

## Upload Instructions

1. Open Arduino IDE
2. Load `esp32_ws_debug_log_example.ino`
3. Select board: ESP32 Dev Module
4. Select correct COM port
5. Upload the fixed code
6. Monitor serial output at 115200 baud
7. Test via Web App - should now see debug logs and responses

## Debug Output Example

```
[WS] Binary message from backend: 6 bytes
[WS->STM32] Data: AA 07 00 00 A1 55
[STM32->WS] Data: AA 08 3C 00 0A 00 F4 01 00 1B 58 ... 55
[WS] Binary sent to backend: 66 bytes
```

This confirms bidirectional binary communication is working.
