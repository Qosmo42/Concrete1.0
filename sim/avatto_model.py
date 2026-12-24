"""Python model of the AVATTO N-TRV16 (HC32L136, PID vjpaih9f) valve regulator, reconstructed from its firmware.

All quantities in the firmware's units: temperature 0.1 C, 1 s tick.
  measurement  FUN_00001e58: 10 one-second samples averaged, + calibration - heat compensation, floored to 0.5 C
  compensation FUN_00004548: acc +1/s while the valve is open (after 120 s), up to 1200; -8 per 11 s while closed
               (after 1950 s); compensation = acc * 17 / 1200  (max 1.7 C)
  regulator    FUN_00005a6c: e = max(0, SP - T); h = DP102 (default 10 = 1.0 C)
               e < h -> closed, < h+10 -> level 1, < h+20 -> level 2, else level 4
               holds: 20 s after each open/close transition (DAT_20000070), 20 s after a setpoint change (DAT_2000004b)
  motor        FUN_00003960: level 0/1/2/4 -> 0 / 60 % / 65 % / 100 % of the calibrated stroke
"""

LEVEL_POS = {0: 0.0, 1: 0.60, 2: 0.65, 4: 1.0}


class Avatto:
    def __init__(self, h_dc=10, cal_dc=0, comp=True):
        self.h, self.cal, self.comp_on = h_dc, cal_dc, comp
        self.level = 0          # DAT_2000005e
        self.open = False       # DAT_20000035 (DP3)
        self.acc = 0            # DAT_2000006c
        self.d6e = 0            # DAT_2000006e: delay before acc moves
        self.c9 = 0             # DAT_200000e9
        self.d70 = 0            # DAT_20000070: hold after open/close
        self.d4b = 0            # DAT_2000004b: hold after setpoint change
        self.sum = self.cnt = 0
        self.T = None           # DAT_200000c6

    def _close(self):
        self.level = 0
        if self.open:
            self.open = False
            self.d6e, self.d70 = 1950, 20

    def _open(self, n):
        if self.level != n:
            self.level = n
            if not self.open:
                self.open = True
                self.d6e, self.d70 = 120, 20

    def tick(self, t_head_c, sp_c, sp_changed):
        if sp_changed:
            self.d4b = 20
        # RTC 1 s: compensation accumulator and hold timer
        if self.d6e == 0:
            if not self.open:
                if self.acc:
                    self.c9 += 1
                    if self.c9 > 10:
                        self.c9 = 0
                        self.acc = max(0, self.acc - 8)
            elif self.acc < 1200:
                self.acc += 1
        else:
            self.d6e -= 1
        if self.d70:
            self.d70 -= 1
        # regulator runs before the measurement in the main loop
        if self.T is not None and self.d4b == 0 and self.d70 == 0:
            sp = int(round(sp_c * 10))
            e = sp - self.T if sp > self.T else 0
            if e < self.h:
                self._close()
            elif e < self.h + 10:
                self._open(1)
            elif e < self.h + 20:
                self._open(2)
            else:
                self._open(4)
        # measurement
        self.sum += int(round(t_head_c * 10))
        self.cnt += 1
        if self.cnt > 9:
            avg = self.sum // self.cnt
            comp = self.acc * 17 // 1200 if self.comp_on else 0
            v = avg + self.cal - comp
            self.T = max(0, v) // 5 * 5
            self.sum = self.cnt = 0
        return LEVEL_POS[self.level]

    def tick_slow(self):
        """1 Hz countdown of the setpoint hold (FUN_00004f08, 100 ms x 10)"""
        if self.d4b:
            self.d4b -= 1
