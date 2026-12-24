"""Python model of the AVATTO TRV06 (_TZE200_hvaxb2tc, MCU HC32L13x, app 1.0.0) valve regulator, from its firmware.

Firmware units: temperature 0.1 C, motor time 1 s, RTC tick 1 min.
  measurement  FUN_00005120 (every wake-up, ~1 min): NTC table 0..50 C interpolated to 0.1 C, then
               T = (ntc // 10) * 10 + calibration * 10 - 30   -> whole degrees, fixed -3.0 C, clamp 0..50 C
  regulator    FUN_000052ac, called by the motor FSM FUN_000047ec (state 3) when idle and
               5 RTC minutes passed, the setpoint or on/off changed, or T moved by >= 3.0 C since the last run.
               Whole degrees: s = SP // 10, t = T // 10
               t > s: d = t - s, step = 25/50/75/100 % for d = 1/2/3/>=4; pos < step -> close to the stop,
                      else pos -= step (pos 0 -> to the stop, else 10 s per 25 %)
               t < s: d = s - t, target = 25/50/75/100 %; pos < target -> open (100 % -> to the stop),
                      pos > target -> close to target, pos == target < 100 -> one more 25 % (10 s)
               t == s: nothing
  motor        time based, 10 s per 25 %, "to the stop" = until the current rises (or 300 s); the stroke time
               measured at adaptation is not used. stroke_s = real full-stroke time of the motor.
"""


class Trv06:
    def __init__(self, cal=0, stroke_s=40.0, offset_dc=30):
        self.cal, self.stroke, self.off = cal, stroke_s, offset_dc
        self.pos_est = 0            # DAT_200001cc, %
        self.x = 0.0                # real valve position, fraction of stroke
        self.T = None
        self.c9 = 0                 # RTC minutes since the last regulator run
        self.last_sp = None
        self.tmin, self.tmax = 0xFFFF, 0
        self.sec = 0
        self.runs = 0

    def _move(self, sec, direction):
        if sec is None:             # to the stop
            self.x = 1.0 if direction > 0 else 0.0
        else:
            self.x = min(1.0, max(0.0, self.x + direction * sec / self.stroke))

    def _regulate(self, sp_dc):
        s, t = sp_dc // 10, self.T // 10
        self.runs += 1
        if t > s:
            d = t - s
            step = 100 if d >= 4 else 25 * d
            if self.pos_est < step:
                self.pos_est = 0
                self._move(None, -1)
            else:
                self.pos_est -= step
                if self.pos_est == 0:
                    self._move(None, -1)
                else:
                    self._move(step // 25 * 10, -1)
        elif t < s:
            d = s - t
            tgt = 100 if d >= 4 else 25 * d
            if self.pos_est < tgt:
                self._move(None if tgt == 100 else (tgt - self.pos_est) // 25 * 10, +1)
                self.pos_est = tgt
            elif tgt < self.pos_est:
                self._move((self.pos_est - tgt) // 25 * 10, -1)
                self.pos_est = tgt
            elif self.pos_est < 100:
                self.pos_est += 25
                self._move(10, +1)

    def tick(self, t_head_c, sp_c, sp_changed):
        """Call every 10 s (plant step). Wake-up, measurement and FSM once a minute."""
        self.sec += 10
        if self.sec % 60:
            return self.x
        self.c9 += 1
        ntc = int(t_head_c * 10)                     # NTC interpolation, 0.1 C (truncated)
        T = (ntc // 10) * 10 + self.cal * 10 - self.off
        self.T = min(500, max(0, T))
        self.tmax = max(self.tmax, self.T)
        self.tmin = min(self.tmin, self.T)
        sp = int(round(sp_c * 10))
        if self.last_sp is None or self.c9 > 4 or sp != self.last_sp or self.tmax - self.tmin > 29:
            self._regulate(sp)
            self.last_sp, self.c9 = sp, 0
            self.tmin, self.tmax = 0xFFFF, 0
        return self.x
