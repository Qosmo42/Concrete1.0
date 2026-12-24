CC      = arm-none-eabi-gcc
CFLAGS  = -mcpu=cortex-m0plus -mthumb -Os -ffreestanding -fno-builtin -nostdlib \
          -ffunction-sections -Wall -Wextra -Werror -std=c11
HOOKS   = t6_meas_hook t6_fsm_hook t6_reg_hook t6_dp_hook t6_init_hook t6_rtc_hook t6_busy_hook
LDFLAGS = -T src/link_t6.ld -nostdlib -nostartfiles -Wl,--gc-sections -Wl,-Map=build/trv_t6.map \
          $(addprefix -Wl$(comma)--undefined=,$(HOOKS))
comma  := ,
STOCK  ?= stock/trv06_dump.bin

all: build/trv06_full.bin

build/trv_t6.elf: src/trv_t6.c src/stock_t6.h src/link_t6.ld ../common/trv_core.h
	@mkdir -p build
	$(CC) $(CFLAGS) $(LDFLAGS) -o $@ src/trv_t6.c -lgcc

build/trv06_full.bin: build/trv_t6.elf patch_t6.py $(STOCK)
	python3 patch_t6.py $(STOCK) build/trv_t6.elf build/trv06

clean:
	rm -rf build

.PHONY: all clean

# embed into the shared flashing tool (no stock bytes inside)
tool: build/trv06_full.bin
	python3 ../tools/embed_payload.py build/trv06_code.bin build/trv_t6.elf ../tools/sea802_tool.py --profile trv06

.PHONY: tool
