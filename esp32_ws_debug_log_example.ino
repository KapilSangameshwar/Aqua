#include <Arduino.h>
#include <WiFi.h>
#include <WebSocketsClient.h>

#define SSID "Kapil"
#define PASSWD "whxn3791"
#define HOSTNAME "stm32-chem-analyzer"
#define STM32_BAUD_RATE 115200
#define STM32_RX_PIN 3
#define STM32_TX_PIN 1

#define WS_BACKEND_IP "103.224.247.23"
#define WS_BACKEND_PORT 8082
#define BUFFER_SIZE 512

HardwareSerial STM32Serial(0);
WebSocketsClient wsBackend;

uint8_t serialToWifi[BUFFER_SIZE];
String stm32DeviceId = "";
bool wsRegistered = false;
unsigned long lastRegisterAttempt = 0;

void printHex(const char* label, const uint8_t* data, size_t len) {
    Serial.print(label);
    for (size_t i = 0; i < len; i++) {
        Serial.printf("%02X ", data[i]);
    }
    Serial.println();
}

void setupWiFi() {
    Serial.print("Connecting to WiFi: ");
    Serial.println(SSID);
    WiFi.mode(WIFI_STA);
    WiFi.begin(SSID, PASSWD);
    int attempts = 0;
    while (WiFi.status() != WL_CONNECTED && attempts < 60) {
        delay(500);
        Serial.print(".");
        attempts++;
    }
    if (WiFi.status() == WL_CONNECTED) {
        Serial.println("\nWiFi connected successfully!");
        Serial.print("IP address: ");
        Serial.println(WiFi.localIP());
    } else {
        Serial.println("\nWiFi connection failed!");
    }
}

void wsBackendEvent(WStype_t type, uint8_t * payload, size_t length) {
    switch (type) {
        case WStype_CONNECTED: {
            Serial.println("[WS] Connected to backend!");
            wsRegistered = false; // Reset registration flag on new connection
            break;
        }
        case WStype_DISCONNECTED:
            Serial.println("[WS] Disconnected from backend!");
            wsRegistered = false;
            break;
        case WStype_TEXT:
            Serial.print("[WS] Text message from backend: ");
            Serial.println((const char*)payload);
            break;
        case WStype_BIN:
            Serial.printf("[WS] Binary message from backend: %d bytes\n", length);
            printHex("[WS->STM32] Data: ", payload, length);
            STM32Serial.write(payload, length);
            break;
        case WStype_ERROR:
            Serial.println("[WS] Backend error!");
            break;
        default:
            Serial.printf("[WS] Unknown event type: %d\n", type);
            break;
    }
}

void setupSerial() {
    Serial.printf("STM32 Serial initialized on pins RX:%d, TX:%d, Baud:%d\n", STM32_RX_PIN, STM32_TX_PIN, STM32_BAUD_RATE);
    STM32Serial.begin(STM32_BAUD_RATE, SERIAL_8N1, STM32_RX_PIN, STM32_TX_PIN);
}

void tryRegisterDeviceId() {
    if (!wsRegistered && wsBackend.isConnected() && stm32DeviceId.length() > 0) {
        String deviceIdMsg = "{\"deviceId\":\"" + stm32DeviceId + "\"}";
        wsBackend.sendTXT(deviceIdMsg);
        Serial.print("[WS] Sent deviceId to backend: ");
        Serial.println(deviceIdMsg);
        wsRegistered = true;
    }
}

void setup() {
    Serial.begin(115200);
    delay(1000);
    Serial.println("\n=== STM32 Chemical Analysis System - WiFi Bridge (WS CLIENT ONLY) ===");
    setupSerial();
    setupWiFi();

    wsBackend.begin(WS_BACKEND_IP, WS_BACKEND_PORT, "/");
    wsBackend.onEvent(wsBackendEvent);
    wsBackend.setReconnectInterval(5000);
    Serial.printf("WebSocket client connecting to ws://%s:%d\n", WS_BACKEND_IP, WS_BACKEND_PORT);

    Serial.println("Setup complete. Waiting for backend connection...");
}

void loop() {
    wsBackend.loop();

    // Read binary data from STM32 and forward to backend
    if (STM32Serial.available()) {
        // Check for text-based deviceId registration first (starts with 'D')
        int firstByte = STM32Serial.peek();
        
        if (firstByte == 'D') {
            // Potential DEVICEID: message - read as text line
            String line = STM32Serial.readStringUntil('\n');
            line.trim();
            if (line.startsWith("DEVICEID:")) {
                stm32DeviceId = line.substring(9);
                stm32DeviceId.trim();
                Serial.print("[STM32] DeviceId received: ");
                Serial.println(stm32DeviceId);
                wsRegistered = false; // force re-registration if deviceId changes
            }
        } else {
            // Binary packet data - read available bytes and forward immediately
            uint8_t buffer[BUFFER_SIZE];
            int len = STM32Serial.available();
            if (len > BUFFER_SIZE) len = BUFFER_SIZE;
            
            int bytesRead = STM32Serial.readBytes(buffer, len);
            
            if (bytesRead > 0 && wsBackend.isConnected()) {
                wsBackend.sendBIN(buffer, bytesRead);
                printHex("[STM32->WS] Data: ", buffer, bytesRead);
            }
        }
    }

    // Try to register deviceId with backend if not already done
    if (!wsRegistered && wsBackend.isConnected() && stm32DeviceId.length() > 0) {
        unsigned long now = millis();
        if (now - lastRegisterAttempt > 2000) { // try every 2 seconds
            tryRegisterDeviceId();
            lastRegisterAttempt = now;
        }
    }
}
