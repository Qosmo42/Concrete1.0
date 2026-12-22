"""SEIR + Hospital compartment simulation, validation, and allocation optimiser.

Fixed model for Problem P8:
  Forward Euler, dt = 0.1 day, 300 days.
  N = 100,000; E0 = 20; I0 = 10; beta = 0.30; sigma = 1/5.2; gamma = 1/7
  dS = -beta*S*I/N
  dE =  beta*S*I/N - sigma*E
  dI =  sigma*E - gamma*I
  dR =  gamma*I
  dH =  p_hosp*sigma*E - H/los   (p_hosp = 0.04, los = 8 days)
"""

from __future__ import annotations

import json
import math
from pathlib import Path


def simulate_euler(
    N: float = 100_000.0,
    E0: float = 20.0,
    I0: float = 10.0,
    beta: float = 0.30,
    sigma: float = 1.0 / 5.2,
    gamma: float = 1.0 / 7.0,
    p_hosp: float = 0.04,
    los: float = 8.0,
    dt: float = 0.1,
    days: int = 300,
    int_day: float | None = None,
    int_effect: float = 0.0,
) -> dict:
    steps = int(round(days / dt))
    S = N - E0 - I0
    E = E0
    I = I0
    R = 0.0
    H = 0.0

    t_arr = [0.0]
    S_arr = [S]
    E_arr = [E]
    I_arr = [I]
    R_arr = [R]
    H_arr = [H]

    max_drift = 0.0
    for k in range(steps):
        t = k * dt
        b = beta * (1.0 - int_effect) if (int_day is not None and t >= int_day) else beta
        inf_rate = b * S * I / N
        prog_rate = sigma * E
        rec_rate = gamma * I
        dis_rate = H / los

        dS = -inf_rate
        dE = inf_rate - prog_rate
        dI = prog_rate - rec_rate
        dR = rec_rate
        dH = p_hosp * prog_rate - dis_rate

        S += dS * dt
        E += dE * dt
        I += dI * dt
        R += dR * dt
        H += dH * dt

        drift = abs((S + E + I + R) - N)
        if drift > max_drift:
            max_drift = drift

        t_arr.append(round((k + 1) * dt, 6))
        S_arr.append(S)
        E_arr.append(E)
        I_arr.append(I)
        R_arr.append(R)
        H_arr.append(H)

    peak_i = max(I_arr)
    peak_i_idx = I_arr.index(peak_i)
    peak_i_day = t_arr[peak_i_idx]

    peak_h = max(H_arr)
    peak_h_idx = H_arr.index(peak_h)
    peak_h_day = t_arr[peak_h_idx]

    s_end = S_arr[-1]
    attack_rate = (N - s_end) / N

    return {
        "t": t_arr,
        "S": S_arr,
        "E": E_arr,
        "I": I_arr,
        "R": R_arr,
        "H": H_arr,
        "peak_i": peak_i,
        "peak_i_day": peak_i_day,
        "peak_h": peak_h,
        "peak_h_day": peak_h_day,
        "s_end": s_end,
        "attack_rate": attack_rate,
        "max_drift": max_drift,
    }


def simulate_rk45(
    N: float = 100_000.0,
    E0: float = 20.0,
    I0: float = 10.0,
    beta: float = 0.30,
    sigma: float = 1.0 / 5.2,
    gamma: float = 1.0 / 7.0,
    p_hosp: float = 0.04,
    los: float = 8.0,
    days: float = 300.0,
    rtol: float = 1e-8,
    atol: float = 1e-10,
) -> dict:
    """Use scipy.integrate.solve_ivp(RK45) if available, else Dormand-Prince RK45."""
    def rhs(_t: float, y: list[float]) -> list[float]:
        S, E, I, R, H = y
        inf_rate = beta * S * I / N
        prog_rate = sigma * E
        rec_rate = gamma * I
        dis_rate = H / los
        return [
            -inf_rate,
            inf_rate - prog_rate,
            prog_rate - rec_rate,
            rec_rate,
            p_hosp * prog_rate - dis_rate,
        ]

    y0 = [N - E0 - I0, E0, I0, 0.0, 0.0]

    try:
        from scipy.integrate import solve_ivp  # type: ignore

        sol = solve_ivp(rhs, (0.0, days), y0, method="RK45", max_step=0.1, rtol=rtol, atol=atol)
        t_arr = sol.t.tolist()
        I_arr = sol.y[2].tolist()
        H_arr = sol.y[4].tolist()
        peak_i = max(I_arr)
        peak_i_day = t_arr[I_arr.index(peak_i)]
        peak_h = max(H_arr)
        peak_h_day = t_arr[H_arr.index(peak_h)]
        return {
            "method": "scipy RK45",
            "peak_i": peak_i,
            "peak_i_day": peak_i_day,
            "peak_h": peak_h,
            "peak_h_day": peak_h_day,
        }
    except ImportError:
        # Pure-Python Dormand-Prince RK45 with fixed small step check + adaptive step
        # Using standard DP54 Butcher tableau
        t = 0.0
        y = y0[:]
        h = 0.1
        peak_i = y[2]
        peak_i_day = 0.0
        peak_h = y[4]
        peak_h_day = 0.0

        while t < days:
            if t + h > days:
                h = days - t
            k1 = rhs(t, y)
            y2 = [y[i] + h * (1 / 5) * k1[i] for i in range(5)]
            k2 = rhs(t + h * (1 / 5), y2)
            y3 = [y[i] + h * ((3 / 40) * k1[i] + (9 / 40) * k2[i]) for i in range(5)]
            k3 = rhs(t + h * (3 / 10), y3)
            y4 = [y[i] + h * ((44 / 45) * k1[i] - (56 / 15) * k2[i] + (32 / 9) * k3[i]) for i in range(5)]
            k4 = rhs(t + h * (4 / 5), y4)
            y5 = [
                y[i]
                + h
                * (
                    (19372 / 6561) * k1[i]
                    - (25360 / 2187) * k2[i]
                    + (64448 / 6561) * k3[i]
                    - (212 / 729) * k4[i]
                )
                for i in range(5)
            ]
            k5 = rhs(t + h * (8 / 9), y5)
            y6 = [
                y[i]
                + h
                * (
                    (9017 / 3168) * k1[i]
                    - (355 / 33) * k2[i]
                    + (46732 / 5247) * k3[i]
                    + (49 / 176) * k4[i]
                    - (5103 / 18656) * k5[i]
                )
                for i in range(5)
            ]
            k6 = rhs(t + h, y6)
            y_new = [
                y[i]
                + h
                * (
                    (35 / 384) * k1[i]
                    + (500 / 1113) * k3[i]
                    + (125 / 192) * k4[i]
                    - (2187 / 6784) * k5[i]
                    + (11 / 84) * k6[i]
                )
                for i in range(5)
            ]
            k7 = rhs(t + h, y_new)
            err_vec = [
                h
                * (
                    (71 / 57600) * k1[i]
                    - (71 / 16695) * k3[i]
                    + (71 / 1920) * k4[i]
                    - (17253 / 339200) * k5[i]
                    + (22 / 525) * k6[i]
                    - (1 / 40) * k7[i]
                )
                for i in range(5)
            ]
            err_norm = 0.0
            for i in range(5):
                sc = atol + rtol * max(abs(y[i]), abs(y_new[i]))
                err_norm += (err_vec[i] / sc) ** 2
            err_norm = math.sqrt(err_norm / 5.0)

            if err_norm <= 1.0 or h <= 1e-6:
                t += h
                y = y_new
                if y[2] > peak_i:
                    peak_i = y[2]
                    peak_i_day = t
                if y[4] > peak_h:
                    peak_h = y[4]
                    peak_h_day = t
                factor = 5.0 if err_norm == 0 else min(5.0, max(0.2, 0.9 * (err_norm ** -0.2)))
                h = min(0.1, h * factor)
            else:
                factor = max(0.1, 0.9 * (err_norm ** -0.25))
                h = h * factor

        return {
            "method": "Dormand-Prince RK45 (pure Python)",
            "peak_i": peak_i,
            "peak_i_day": peak_i_day,
            "peak_h": peak_h,
            "peak_h_day": peak_h_day,
        }


def final_size_equation(r0: float) -> float:
    """Solve z = 1 - exp(-R0 * z) by fixed-point iteration."""
    z = 0.5
    for _ in range(500):
        z_next = 1.0 - math.exp(-r0 * z)
        if abs(z_next - z) < 1e-12:
            return z_next
        z = z_next
    return z


def bed_overload_stats(t: list[float], H: list[float], limit: float, dt: float = 0.1) -> dict:
    over_indices = [i for i, h in enumerate(H) if h > limit]
    if not over_indices:
        return {"days_over": 0.0, "start_day": None, "end_day": None, "shortfall": 0.0}
    start_day = t[over_indices[0]]
    end_day = t[over_indices[-1]]
    days_over = len(over_indices) * dt
    shortfall = max(0.0, max(H) - limit)
    return {
        "days_over": days_over,
        "start_day": start_day,
        "end_day": end_day,
        "shortfall": shortfall,
    }


def allocate_beds(total_beds: float, peak_demand: float, zones: list[dict]) -> dict:
    """Compare Greedy priority, Equal split, and Proportional split."""
    demands = [peak_demand * z["share"] for z in zones]
    weights = [z["weight"] for z in zones]

    # 1. Greedy by highest weight (optimal fractional knapsack)
    remaining = total_beds
    greedy_alloc = [0.0] * len(zones)
    order = sorted(range(len(zones)), key=lambda i: (-weights[i], i))
    for i in order:
        give = min(demands[i], remaining)
        greedy_alloc[i] = give
        remaining -= give

    # 2. Equal split (capped at demand, redistribute leftover? check both simple and capped)
    equal_simple = [min(demands[i], total_beds / len(zones)) for i in range(len(zones))]
    # Also compute equal with leftover redistribution to see which matches 186
    rem_eq = total_beds
    eq_redist = [0.0] * len(zones)
    open_idx = list(range(len(zones)))
    while open_idx and rem_eq > 1e-9:
        share = rem_eq / len(open_idx)
        capped = [i for i in open_idx if demands[i] <= share + 1e-9]
        if not capped:
            for i in open_idx:
                eq_redist[i] = share
            rem_eq = 0.0
            break
        for i in capped:
            eq_redist[i] = demands[i]
            rem_eq -= demands[i]
        open_idx = [i for i in open_idx if i not in capped]

    # 3. Proportional split
    total_demand = sum(demands)
    prop_alloc = [min(demands[i], total_beds * (demands[i] / total_demand)) for i in range(len(zones))]

    def stats(alloc: list[float]) -> dict:
        shortfalls = [max(0.0, demands[i] - alloc[i]) for i in range(len(zones))]
        weighted = sum(weights[i] * shortfalls[i] for i in range(len(zones)))
        unweighted = sum(shortfalls)
        return {
            "alloc": alloc,
            "shortfalls": shortfalls,
            "weighted_shortfall": weighted,
            "unweighted_shortfall": unweighted,
        }

    return {
        "zones": [z["name"] for z in zones],
        "shares": [z["share"] for z in zones],
        "weights": weights,
        "demands": demands,
        "greedy": stats(greedy_alloc),
        "equal_simple": stats(equal_simple),
        "equal_redist": stats(eq_redist),
        "proportional": stats(prop_alloc),
    }


def main() -> None:
    N = 100_000.0
    beta = 0.30
    sigma = 1.0 / 5.2
    gamma = 1.0 / 7.0
    r0 = beta / gamma
    bed_limit = 328.0
    lead_time = 10.0

    base = simulate_euler()
    rk = simulate_rk45()
    z = final_size_equation(r0)
    overload_base = bed_overload_stats(base["t"], base["H"], bed_limit)
    latest_surge_start = overload_base["start_day"] - lead_time

    # Interventions: 33% cut in beta
    int40 = simulate_euler(int_day=40, int_effect=0.33)
    int80 = simulate_euler(int_day=80, int_effect=0.33)
    int100 = simulate_euler(int_day=100, int_effect=0.33)
    ov40 = bed_overload_stats(int40["t"], int40["H"], bed_limit)
    ov80 = bed_overload_stats(int80["t"], int80["H"], bed_limit)
    ov100 = bed_overload_stats(int100["t"], int100["H"], bed_limit)

    zones = [
        {"name": "ICU", "share": 0.22, "weight": 4},
        {"name": "High-dependency", "share": 0.22, "weight": 3},
        {"name": "Isolation", "share": 0.18, "weight": 2},
        {"name": "General", "share": 0.38, "weight": 1},
    ]
    alloc = allocate_beds(bed_limit, base["peak_h"], zones)

    print("=== BASELINE FORWARD EULER (dt=0.1, 300 days) ===")
    print(f"Peak infectious: {base['peak_i']:.2f} (round {round(base['peak_i'])}) on day {base['peak_i_day']:.1f}")
    print(f"Peak beds:       {base['peak_h']:.2f} (round {round(base['peak_h'])}) on day {base['peak_h_day']:.1f}")
    print(f"Attack rate:     {base['attack_rate']*100:.2f}%")
    print(f"S at day 300:    {base['s_end']:.2f} (round {round(base['s_end'])})")
    print(f"Max pop drift:   {base['max_drift']:.3e}")
    print(f"Final-size z:    {z*100:.2f}%")
    print(f"RK45 ({rk['method']}): peak I = {rk['peak_i']:.2f} (round {round(rk['peak_i'])}) on day {rk['peak_i_day']:.1f}")
    diff_pct = abs(base["peak_i"] - rk["peak_i"]) / rk["peak_i"] * 100
    print(f"Euler vs RK45:   {diff_pct:.2f}% apart")

    print("\n=== CAPACITY CHECK (LIMIT = 328 BEDS) ===")
    print(f"Over limit:      day {overload_base['start_day']:.1f} to {overload_base['end_day']:.1f} ({overload_base['days_over']:.1f} days)")
    print(f"Peak shortfall:  {overload_base['shortfall']:.2f} (round {round(overload_base['shortfall'])})")
    print(f"Latest 10-day surge build start: day {latest_surge_start:.1f}")

    print("\n=== INTERVENTIONS (33% cut in beta) ===")
    print(f"Day 40:  peak beds {int40['peak_h']:.2f} (round {round(int40['peak_h'])}), days over = {ov40['days_over']:.1f}")
    print(f"Day 80:  peak beds {int80['peak_h']:.2f} (round {round(int80['peak_h'])}), days over = {ov80['days_over']:.1f}")
    print(f"Day 100: peak beds {int100['peak_h']:.2f} (round {round(int100['peak_h'])}), days over = {ov100['days_over']:.1f}")

    print("\n=== ALLOCATION (328 beds, peak demand = {:.2f}) ===".format(base["peak_h"]))
    print(f"Priority (greedy) weighted shortfall: {alloc['greedy']['weighted_shortfall']:.2f}")
    print(f"Equal (simple)    weighted shortfall: {alloc['equal_simple']['weighted_shortfall']:.2f}")
    print(f"Equal (redist)    weighted shortfall: {alloc['equal_redist']['weighted_shortfall']:.2f}")
    print(f"Proportional      weighted shortfall: {alloc['proportional']['weighted_shortfall']:.2f}")
    for i, zname in enumerate(alloc["zones"]):
        print(
            f"  {zname:16s} demand={alloc['demands'][i]:6.2f} w={alloc['weights'][i]} "
            f"greedy={alloc['greedy']['alloc'][i]:6.2f} "
            f"eq_s={alloc['equal_simple']['alloc'][i]:6.2f} "
            f"eq_r={alloc['equal_redist']['alloc'][i]:6.2f} "
            f"prop={alloc['proportional']['alloc'][i]:6.2f}"
        )

    # Assertions against expected results
    assert abs(round(base["peak_i"]) - 9716) <= 1, f"peak_i mismatch: {base['peak_i']}"
    assert abs(base["peak_i_day"] - 110.0) <= 0.5, f"peak_i_day mismatch: {base['peak_i_day']}"
    assert abs(round(base["peak_h"]) - 439) <= 1, f"peak_h mismatch: {base['peak_h']}"
    assert abs(base["peak_h_day"] - 111.0) <= 1.0, f"peak_h_day mismatch: {base['peak_h_day']}"
    assert abs(base["attack_rate"] * 100 - 82.0) <= 0.5, f"attack_rate mismatch: {base['attack_rate']}"
    assert abs(round(base["s_end"]) - 17737) <= 5, f"s_end mismatch: {base['s_end']}"
    assert base["max_drift"] < 1e-9, f"drift too high: {base['max_drift']}"
    assert abs(z * 100 - 82.2) <= 0.1, f"final size mismatch: {z}"
    assert abs(round(rk["peak_i"]) - 9695) <= 5, f"RK45 peak_i mismatch: {rk['peak_i']}"
    assert diff_pct < 0.3, f"Euler vs RK45 diff too high: {diff_pct}"
    assert abs(overload_base["start_day"] - 95.0) <= 1.0, f"overload start mismatch: {overload_base['start_day']}"
    assert abs(overload_base["end_day"] - 128.0) <= 1.0, f"overload end mismatch: {overload_base['end_day']}"
    assert abs(overload_base["days_over"] - 33.0) <= 1.0, f"days over mismatch: {overload_base['days_over']}"
    assert abs(round(overload_base["shortfall"]) - 111) <= 1, f"shortfall mismatch: {overload_base['shortfall']}"
    assert abs(latest_surge_start - 85.0) <= 1.0, f"surge start mismatch: {latest_surge_start}"
    assert abs(round(int40["peak_h"]) - 128) <= 2, f"int40 mismatch: {int40['peak_h']}"
    assert abs(round(int80["peak_h"]) - 227) <= 2, f"int80 mismatch: {int80['peak_h']}"
    assert abs(round(int100["peak_h"]) - 398) <= 2, f"int100 mismatch: {int100['peak_h']}"
    assert abs(ov100["days_over"] - 20.0) <= 1.5, f"int100 days_over mismatch: {ov100['days_over']}"

    print("\nALL SEIR/H ASSERTIONS PASSED!")

    # Export daily series (every 1 day = every 10 steps) for clean charts
    daily_idx = list(range(0, len(base["t"]), 10))
    out = {
        "params": {
            "N": N,
            "E0": 20,
            "I0": 10,
            "beta": beta,
            "sigma": sigma,
            "gamma": gamma,
            "R0": r0,
            "p_hosp": 0.04,
            "los": 8.0,
            "dt": 0.1,
            "days": 300,
            "bed_limit": bed_limit,
            "lead_time": lead_time,
        },
        "baseline": {
            "peak_i": base["peak_i"],
            "peak_i_day": base["peak_i_day"],
            "peak_h": base["peak_h"],
            "peak_h_day": base["peak_h_day"],
            "attack_rate": base["attack_rate"],
            "s_end": base["s_end"],
            "max_drift": base["max_drift"],
            "overload": overload_base,
            "latest_surge_start": latest_surge_start,
        },
        "validation": {
            "final_size_z": z,
            "rk45": rk,
            "euler_vs_rk45_pct": diff_pct,
        },
        "interventions": {
            "day40": {"peak_h": int40["peak_h"], "peak_h_day": int40["peak_h_day"], "overload": ov40},
            "day80": {"peak_h": int80["peak_h"], "peak_h_day": int80["peak_h_day"], "overload": ov80},
            "day100": {"peak_h": int100["peak_h"], "peak_h_day": int100["peak_h_day"], "overload": ov100},
        },
        "allocation": alloc,
        "daily": {
            "t": [base["t"][i] for i in daily_idx],
            "S": [round(base["S"][i], 2) for i in daily_idx],
            "E": [round(base["E"][i], 2) for i in daily_idx],
            "I": [round(base["I"][i], 2) for i in daily_idx],
            "R": [round(base["R"][i], 2) for i in daily_idx],
            "H": [round(base["H"][i], 2) for i in daily_idx],
            "H_d40": [round(int40["H"][i], 2) for i in daily_idx],
            "H_d80": [round(int80["H"][i], 2) for i in daily_idx],
            "H_d100": [round(int100["H"][i], 2) for i in daily_idx],
        },
    }
    Path("simulation_results.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
    print("Wrote simulation_results.json")


if __name__ == "__main__":
    main()
