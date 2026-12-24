PS5_PAYLOAD_SDK ?= /tmp/opencode/ps5sdk
include $(PS5_PAYLOAD_SDK)/toolchain/prospero.mk

all: shellui-toolbox.elf

shellui-toolbox.elf: shellui-toolbox.c
	$(CC) -O2 -Wall -Wextra -o $@ $^

clean:
	rm -f shellui-toolbox.elf
