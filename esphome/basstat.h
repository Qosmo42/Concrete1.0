#pragma once
// Minimal BACnet MS/TP master for a BAST-221C-B2 on an M5 Atom + Atomic RS485.
// RX GPIO22, TX GPIO19, 38400 8N1, our MAC 2, stat MAC 1. Read-only.

#include <Arduino.h>
#include <cmath>
#include <cstring>
#include "esphome/core/log.h"

static constexpr int kRs485Rx = 22;
static constexpr int kRs485Tx = 19;
static constexpr uint8_t kOurMac = 2;
static constexpr uint8_t kStatMac = 1;

static HardwareSerial *g_rs = nullptr;
static volatile float g_temp = NAN;
static volatile float g_setpoint = NAN;
static volatile float g_heat = NAN;
static volatile float g_cool = NAN;
static volatile uint32_t g_ok_ms = 0;
static volatile uint32_t g_pfm = 0;
static volatile uint32_t g_tok = 0;
static volatile uint32_t g_replies = 0;
static TaskHandle_t g_task = nullptr;

static uint8_t crc8_byte(uint8_t data, uint8_t crc) {
  uint16_t c = crc ^ data;
  c = c ^ (c << 1) ^ (c << 2) ^ (c << 3) ^ (c << 4) ^ (c << 5) ^ (c << 6) ^ (c << 7);
  return ((c & 0xFE) ^ ((c >> 8) & 1)) & 0xFF;
}
static uint8_t header_crc(const uint8_t *d, size_t n) {
  uint8_t crc = 0xFF;
  for (size_t i = 0; i < n; i++) crc = crc8_byte(d[i], crc);
  return ~crc;
}
static uint16_t crc16_byte(uint8_t data, uint16_t crc) {
  uint16_t lo = (crc & 0xFF) ^ data;
  return ((crc >> 8) ^ (lo << 8) ^ (lo << 3) ^ (lo << 12) ^ (lo >> 4) ^ (lo & 0x0F) ^
          ((lo & 0x0F) << 7)) &
         0xFFFF;
}
static uint16_t data_crc(const uint8_t *d, size_t n) {
  uint16_t crc = 0xFFFF;
  for (size_t i = 0; i < n; i++) crc = crc16_byte(d[i], crc);
  return ~crc;
}

static void send_frame(uint8_t ftype, uint8_t dest, uint8_t src, const uint8_t *payload, uint16_t len) {
  uint8_t hdr[5] = {ftype, dest, src, (uint8_t)(len >> 8), (uint8_t)len};
  uint8_t hc = header_crc(hdr, 5);
  g_rs->write(0x55);
  g_rs->write(0xFF);
  g_rs->write(hdr, 5);
  g_rs->write(hc);
  if (len) {
    g_rs->write(payload, len);
    uint16_t c = data_crc(payload, len);
    g_rs->write((uint8_t)(c & 0xFF));
    g_rs->write((uint8_t)(c >> 8));
  }
  g_rs->flush();
}

static void send_read(uint8_t invoke, uint16_t obj_type, uint32_t inst) {
  uint32_t oid = ((uint32_t)(obj_type & 0x3FF) << 22) | (inst & 0x3FFFFF);
  uint8_t apdu[13] = {
      0x01, 0x04, 0x02, 0x05, invoke, 0x0C, 0x0C, (uint8_t)(oid >> 24), (uint8_t)(oid >> 16),
      (uint8_t)(oid >> 8), (uint8_t)oid, 0x19, 85};
  send_frame(0x05, kStatMac, kOurMac, apdu, sizeof(apdu));
}

static char g_last_hex[80];
static bool parse_real(const uint8_t *p, size_t n, float *out) {
  for (size_t i = 0; i + 6 < n; i++) {
    if (p[i] == 0x3E && p[i + 1] == 0x44 && p[i + 6] == 0x3F) {
      uint32_t bits = ((uint32_t)p[i + 2] << 24) | ((uint32_t)p[i + 3] << 16) | ((uint32_t)p[i + 4] << 8) |
                      p[i + 5];
      float f;
      memcpy(&f, &bits, 4);
      if (f > -40.f && f < 150.f) {
        *out = f;
        return true;
      }
    }
  }
  return false;
}

struct Query {
  uint16_t type;
  uint32_t inst;
  volatile float *dest;
};
static Query kQueries[] = {
    {0, 0, &g_temp},
    {0, 1, &g_setpoint},
    {2, 3, &g_heat},
    {2, 0, &g_cool},
};

static void basstat_task(void *) {
  uint8_t buf[512];
  size_t n = 0;
  uint8_t invoke = 1;
  int qi = 0;
  bool waiting = false;
  uint32_t sent_at = 0;
  for (;;) {
    while (g_rs->available() && n < sizeof(buf)) {
      buf[n++] = (uint8_t)g_rs->read();
    }
    size_t i = 0;
    while (i + 8 <= n) {
      if (!(buf[i] == 0x55 && buf[i + 1] == 0xFF)) {
        i++;
        continue;
      }
      uint8_t hdr[5] = {buf[i + 2], buf[i + 3], buf[i + 4], buf[i + 5], buf[i + 6]};
      if (header_crc(hdr, 5) != buf[i + 7]) {
        i++;
        continue;
      }
      uint16_t len = ((uint16_t)hdr[3] << 8) | hdr[4];
      if (len > 480) {
        i++;
        continue;
      }
      size_t total = 8 + (len ? len + 2 : 0);
      if (i + total > n) break;
      const uint8_t *payload = buf + i + 8;
      if (len) {
        uint16_t got = payload[len] | ((uint16_t)payload[len + 1] << 8);
        if (data_crc(payload, len) != got) {
          i++;
          continue;
        }
      }
      uint8_t ftype = hdr[0], dest = hdr[1], src = hdr[2];
      if (src != kOurMac && ftype == 0x01 && src == kStatMac && dest == kOurMac) {
        g_pfm++;
        delay(1);
        send_frame(0x02, kStatMac, kOurMac, nullptr, 0);
      } else if (src != kOurMac && ftype == 0x00 && dest == kOurMac) {
        g_tok++;
        Query q = kQueries[qi];
        delay(1);
        send_read(invoke, q.type, q.inst);
        invoke = invoke == 255 ? 1 : invoke + 1;
        waiting = true;
        sent_at = millis();
      } else if (waiting && src == kStatMac && dest == kOurMac && (ftype == 0x05 || ftype == 0x06) && len) {
        g_replies++;
        float v;
        bool ok = parse_real(payload, len, &v);
        if ((g_replies % 250) == 1) {
          size_t show = len < 24 ? len : 24;
          size_t o = 0;
          for (size_t b = 0; b < show && o + 3 < sizeof(g_last_hex); b++)
            o += snprintf(g_last_hex + o, sizeof(g_last_hex) - o, "%02x", payload[b]);
          ESP_LOGI("basstat", "reply q=%d len=%u ok=%d v=%.2f raw=%s", qi, (unsigned)len, ok,
                   ok ? v : -999.f, g_last_hex);
        }
        if (ok) {
          *kQueries[qi].dest = v;
          g_ok_ms = millis();
        }
        delay(1);
        send_frame(0x00, kStatMac, kOurMac, nullptr, 0);
        qi = (qi + 1) % (int)(sizeof(kQueries) / sizeof(kQueries[0]));
        waiting = false;
      }
      i += total;
    }
    if (i && i <= n) {
      memmove(buf, buf + i, n - i);
      n -= i;
    } else if (i > n) {
      n = 0;
    }
    if (waiting && millis() - sent_at > 400) waiting = false;
    static uint32_t last_log = 0;
    if (millis() - last_log > 5000) {
      last_log = millis();
      ESP_LOGI("basstat", "pfm=%u tok=%u replies=%u temp=%.1f sp=%.1f",
               (unsigned)g_pfm, (unsigned)g_tok, (unsigned)g_replies, g_temp, g_setpoint);
    }
    if (!g_rs->available()) delay(1);
  }
}

static void basstat_start() {
  if (g_task) return;
  g_rs = &Serial2;
  g_rs->setRxBufferSize(1024);
  g_rs->begin(38400, SERIAL_8N1, kRs485Rx, kRs485Tx);
  // Known-good PFM header CRC (MAC1 -> MAC2): 01 02 01 00 00 -> 0xF5
  const uint8_t known[5] = {0x01, 0x02, 0x01, 0x00, 0x00};
  if (header_crc(known, 5) != 0xF5) {
    Serial.println("[basstat] crc self-check FAILED");
  }
  xTaskCreatePinnedToCore(basstat_task, "basstat", 8192, nullptr, 5, &g_task, 1);
}

static float basstat_temp() { return g_temp; }
static float basstat_setpoint() { return g_setpoint; }
static float basstat_heat() { return g_heat; }
static float basstat_cool() { return g_cool; }
static bool basstat_online() { return g_ok_ms != 0 && (millis() - g_ok_ms) < 60000; }
