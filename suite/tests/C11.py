from dtest import case, eq, raises, run, sol

class Sender:
    def __init__(self, script):
        self.script, self.calls = list(script), []
    def __call__(self, msg):
        self.calls.append(msg)
        r = self.script.pop(0) if self.script else True
        if isinstance(r, Exception): raise r
        return r

def go(script, **kw):
    s, sleeps = Sender(script), []
    ok = sol().send_with_retry(s, "hello", sleep=sleeps.append, **kw)
    return ok, len(s.calls), sleeps

@case
def first_try_success():
    eq(go([True]), (True, 1, []))

@case
def retries_with_backoff_then_success():
    eq(go([OSError("x"), False, True]), (True, 3, [0.5, 1.0]))

@case
def gives_up_after_retries():
    eq(go([OSError()] * 10), (False, 4, [0.5, 1.0, 2.0]))

@case
def custom_retries_and_delay():
    eq(go([False] * 10, retries=2, base_delay=0.25), (False, 3, [0.25, 0.5]))

@case
def zero_retries():
    eq(go([False], retries=0), (False, 1, []))

@case
def never_raises_on_exception_subclass():
    eq(go([RuntimeError("boom"), ValueError("v")], retries=1)[0], False)

@case
def truthy_non_true_is_failure():
    eq(go(["ok", True])[1], 2)

@case
def negative_retries_valueerror():
    raises(ValueError, sol().send_with_retry, lambda m: True, "x", retries=-1, sleep=lambda s: None)

@case
def message_passed_through():
    s = Sender([True]); sol().send_with_retry(s, "msg-42", sleep=lambda x: None); eq(s.calls, ["msg-42"])

@case
def fmt_ms():
    f = sol().format_duration; eq(f(0), "0ms"); eq(f(999), "999ms")

@case
def fmt_seconds_truncates():
    f = sol().format_duration; eq(f(1000), "1.0s"); eq(f(12399), "12.3s"); eq(f(59999), "59.9s")

@case
def fmt_minutes():
    f = sol().format_duration; eq(f(60000), "1m 00s"); eq(f(754999), "12m 34s")

@case
def fmt_hours():
    f = sol().format_duration; eq(f(3600000), "1h 00m 00s"); eq(f(3723000), "1h 02m 03s"); eq(f(90061000), "25h 01m 01s")

@case
def fmt_negative_and_type():
    f = sol().format_duration; raises(ValueError, f, -1); raises(TypeError, f, 1.5); raises(TypeError, f, True)

run()
