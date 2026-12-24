CC      = arm-none-eabi-gcc
CFLAGS  = -mcpu=cortex-m0plus -mthumb -Os -ffreestanding -fno-builtin -nostdlib \
          -ffunction-sections -Wall -Wextra -Werror -std=c11
LDFLAGS = -T src/link.ld -nostdlib -nostartfiles -Wl,--gc-sections -Wl,-Map=build/trv_patch.map
STOCK  ?= stock/hc32_dump.bin

all: build/sea802_trv_full.bin

build/trv_patch.elf: src/trv_patch.c src/stock.h src/link.ld common/trv_core.h
	@mkdir -p build
	$(CC) $(CFLAGS) $(LDFLAGS) -Wl,--undefined=trv_init_hook -Wl,--undefined=trv_rx_hook -o $@ src/trv_patch.c -lgcc

build/sea802_trv_full.bin: build/trv_patch.elf patch.py $(STOCK)
	python3 patch.py $(STOCK) build/trv_patch.elf build/sea802_trv

# single-file flashing tool with the patch embedded (no stock bytes inside)
tool: build/sea802_trv_full.bin
	python3 tools/embed_payload.py build/sea802_trv_code.bin build/trv_patch.elf tools/sea802_tool.py --profile sea802

test-tool: tool
	python3 tools/test_tool.py

clean:
	rm -rf build

.PHONY: all tool test-tool clean
