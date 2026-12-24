CC      = arm-none-eabi-gcc
CFLAGS  = -mcpu=cortex-m0plus -mthumb -Os -ffreestanding -fno-builtin -nostdlib \
          -ffunction-sections -Wall -Wextra -Werror -std=c11
HOOKS   = av_init_hook av_reg_hook av_motor_hook av_meas_hook av_dp_hook av_all_dp_hook av_pi_branch av_temp_hook
LDFLAGS = -T src/link_av.ld -nostdlib -nostartfiles -Wl,--gc-sections -Wl,-Map=build/trv_avatto.map \
          $(addprefix -Wl$(comma)--undefined=,$(HOOKS))
comma  := ,
STOCK  ?= stock/avatto_dump.bin

all: build/avatto_trv_full.bin

build/trv_avatto.elf: src/trv_avatto.c src/stock_av.h src/link_av.ld ../common/trv_core.h
	@mkdir -p build
	$(CC) $(CFLAGS) $(LDFLAGS) -o $@ src/trv_avatto.c -lgcc

build/avatto_trv_full.bin: build/trv_avatto.elf patch_av.py $(STOCK)
	python3 patch_av.py $(STOCK) build/trv_avatto.elf build/avatto_trv

clean:
	rm -rf build

.PHONY: all clean

# embed into the shared flashing tool (no stock bytes inside)
tool: build/avatto_trv_full.bin
	python3 ../tools/embed_payload.py build/avatto_trv_code.bin build/trv_avatto.elf ../tools/sea802_tool.py --profile avatto

.PHONY: tool
