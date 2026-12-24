#pragma once
// Flash ring of thermostat samples. One 16-byte record per wake.
// Partition "hist" is 384 KB, so this holds 24576 samples: about 85 days at 5 minutes.

#include <cstdint>
#include <cstdio>
#include <cstring>

#include "esp_log.h"
#include "esp_partition.h"

static const uint32_t HIST_BYTES = 0x60000;
static const uint32_t HIST_REC_SIZE = 16;
static const uint32_t HIST_N = HIST_BYTES / HIST_REC_SIZE;
static const uint16_t HIST_MAGIC = 0xC1A5;

struct HistRec {
  uint32_t epoch;
  int16_t temp_x10;
  uint8_t rh;
  uint8_t sp;
  uint16_t mv;
  uint16_t magic;
  uint16_t pad;
  uint16_t pad2;
} __attribute__((packed));

static_assert(sizeof(HistRec) == 16, "history record must be 16 bytes");

struct HistIdx {
  int head;
  int ack;
};

inline const esp_partition_t *hist_part() {
  return esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_ANY, "hist");
}

inline bool hist_append(HistIdx &idx, const HistRec &in) {
  const esp_partition_t *part = hist_part();
  if (part == nullptr || part->size < HIST_BYTES) {
    ESP_LOGE("hist", "partition missing");
    return false;
  }
  int head = idx.head;
  int ack = idx.ack;
  if (head < 0 || ack < 0 || ack > head) {
    head = 0;
    ack = 0;
  }
  uint32_t slot = (uint32_t) head % HIST_N;
  uint32_t off = slot * HIST_REC_SIZE;
  if ((off % 4096) == 0) {
    esp_err_t err = esp_partition_erase_range(part, off, 4096);
    if (err != ESP_OK) {
      ESP_LOGE("hist", "erase %lu failed %d", (unsigned long) off, err);
      return false;
    }
    if (head >= (int) HIST_N) {
      int drop_to = head - (int) HIST_N + (int) (4096 / HIST_REC_SIZE);
      if (ack < drop_to)
        ack = drop_to;
    }
  }
  HistRec rec = in;
  rec.magic = HIST_MAGIC;
  rec.pad = 0;
  esp_err_t err = esp_partition_write(part, off, &rec, sizeof(rec));
  if (err != ESP_OK) {
    ESP_LOGE("hist", "write %lu failed %d", (unsigned long) off, err);
    return false;
  }
  head++;
  idx.head = head;
  idx.ack = ack;
  ESP_LOGI("hist", "saved head=%d pending=%d t=%lu f=%d", head, head - ack, (unsigned long) rec.epoch, rec.temp_x10);
  return true;
}

inline bool hist_read(int head, int index, HistRec &out) {
  if (index < 0 || index >= head)
    return false;
  if (head > (int) HIST_N && index < head - (int) HIST_N)
    return false;
  const esp_partition_t *part = hist_part();
  if (part == nullptr)
    return false;
  uint32_t slot = (uint32_t) index % HIST_N;
  esp_err_t err = esp_partition_read(part, slot * HIST_REC_SIZE, &out, sizeof(out));
  if (err != ESP_OK || out.magic != HIST_MAGIC)
    return false;
  return true;
}

inline int hist_format(const HistRec &rec, char *buf, int cap) {
  char fbuf[16];
  char rhbuf[8];
  char mvbuf[8];
  if (rec.temp_x10 == (int16_t) 0x8000) {
    snprintf(fbuf, sizeof(fbuf), "null");
  } else {
    int v = rec.temp_x10;
    const char *sign = "";
    if (v < 0) {
      sign = "-";
      v = -v;
    }
    snprintf(fbuf, sizeof(fbuf), "%s%d.%d", sign, v / 10, v % 10);
  }
  if (rec.rh == 255)
    snprintf(rhbuf, sizeof(rhbuf), "null");
  else
    snprintf(rhbuf, sizeof(rhbuf), "%u", rec.rh);
  if (rec.mv == 0)
    snprintf(mvbuf, sizeof(mvbuf), "null");
  else
    snprintf(mvbuf, sizeof(mvbuf), "%u", rec.mv);
  return snprintf(buf, cap, "{\"t\":%lu,\"f\":%s,\"rh\":%s,\"sp\":%u,\"mv\":%s}", (unsigned long) rec.epoch, fbuf, rhbuf,
                  rec.sp, mvbuf);
}
