from dtest import case, close, raises, run, sol

@case
def plain_shift():
    close(sol().shift_hours("2026-06-10 07:00", "2026-06-10 15:30"), 8.5)

@case
def overnight_shift():
    close(sol().shift_hours("2026-06-10 22:00", "2026-06-11 06:15"), 8.25)

@case
def spring_forward_is_shorter():
    close(sol().shift_hours("2026-03-07 22:00", "2026-03-08 06:00"), 7.0)

@case
def fall_back_is_longer():
    close(sol().shift_hours("2026-10-31 22:00", "2026-11-01 06:00"), 9.0)

@case
def ambiguous_time_uses_first_occurrence():
    s = sol()
    close(s.shift_hours("2026-11-01 00:00", "2026-11-01 01:30"), 1.5)
    close(s.shift_hours("2026-11-01 01:30", "2026-11-01 03:00"), 2.5)

@case
def multi_day_counts_days():
    close(sol().shift_hours("2026-03-07 08:00", "2026-03-09 08:00"), 47.0)
    close(sol().shift_hours("2026-06-01 08:00", "2026-06-03 09:00"), 49.0)

@case
def nonexistent_local_time_rejected():
    raises(ValueError, sol().shift_hours, "2026-03-08 02:30", "2026-03-08 08:00")
    raises(ValueError, sol().shift_hours, "2026-03-08 00:00", "2026-03-08 02:15")

@case
def out_not_after_in_rejected():
    raises(ValueError, sol().shift_hours, "2026-06-10 15:00", "2026-06-10 07:00")
    raises(ValueError, sol().shift_hours, "2026-06-10 07:00", "2026-06-10 07:00")

@case
def rounds_to_hundredths():
    close(sol().shift_hours("2026-06-10 07:00", "2026-06-10 07:20"), 0.33, 1e-9)

run()
