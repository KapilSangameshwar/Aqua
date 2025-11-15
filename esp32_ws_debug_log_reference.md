# ESP32 WebSocket Debug Log Reference

This file documents the debug log points added to the ESP32 firmware for troubleshooting backend communication and device command reception.

## Log Points Addedu

1. **WebSocket Connection Events**
   - On connect/disconnect/error, prints status.
2. **DeviceId Registration**
   - Prints when deviceId is received from STM32 and when sent to backend.
3. **WebSocket Message Reception**
   - On text: prints message.
   - On binary: prints length and hex dump.
4. **Serial Data Forwarding**
   - Prints hex dump of data sent from STM32 to backend.
5. **Command Forwarding to STM32**
   - Prints hex dump of data sent from backend to STM32.

## Usage
Monitor the ESP32 serial output at 115200 baud to see all debug logs.
