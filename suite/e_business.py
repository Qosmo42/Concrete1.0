"""E. Business math."""
from lqg.checks import E, F, I, N

CAT = "E. Business math"
ITEMS = []


def item(id, title, prompt, golden, checks):
    ITEMS.append({"id": id, "category": CAT, "title": title, "kind": "json",
                  "prompt": prompt.strip(), "golden": golden, "checks": checks})


# ---------------------------------------------------------------- E01
lines = [(4.10, 12.99), (18.50, 39.95), (62.00, 119.00), (210.00, 329.00), (980.00, 1150.00), (1.20, 4.99)]
pcts = [(r - c) / r * 100 for c, r in lines]
simple = sum(pcts) / len(pcts)
tot_r = sum(r for _, r in lines)
tot_gp = sum(r - c for c, r in lines)
weighted = tot_gp / tot_r * 100
low = min(range(6), key=lambda i: pcts[i]) + 1
e01 = {"total_retail": tot_r, "total_gp": tot_gp, "simple_avg_gp_pct": simple, "weighted_gp_pct": weighted,
       "difference_pp": simple - weighted, "higher_metric": "SIMPLE", "lowest_margin_line": low}
table = "\n".join(f"| {i + 1} | {c:.2f} | {r:.2f} |" for i, (c, r) in enumerate(lines))
item("E01", "Simple vs. revenue-weighted GP%", f"""
A salesperson closed an order with these six product lines (one unit each):

| Line | Cost ($) | Retail ($) |
|---:|---:|---:|
{table}

Line GP% = (retail - cost) / retail × 100. Compute:
- total_retail, total_gp (dollars)
- simple_avg_gp_pct: the plain average of the six line GP% values
- weighted_gp_pct: total_gp / total_retail × 100
- difference_pp: simple_avg_gp_pct - weighted_gp_pct (percentage points)
- higher_metric: SIMPLE | WEIGHTED
- lowest_margin_line: line number with the lowest GP%

Return JSON:
{{"total_retail":0,"total_gp":0,"simple_avg_gp_pct":0,"weighted_gp_pct":0,"difference_pp":0,"higher_metric":"...","lowest_margin_line":0}}
""", e01, [N("total_retail", tot_r), N("total_gp", tot_gp), N("simple_avg_gp_pct", simple, 0.02),
           N("weighted_gp_pct", weighted, 0.02), N("difference_pp", simple - weighted, 0.03),
           E("higher_metric", "SIMPLE"), I("lowest_margin_line", low)])

# ---------------------------------------------------------------- E02
bands = [("B1", 1842.30, 1011.75, 0.65), ("B2", 3120.85, 1607.90, 0.55), ("B3", 4410.00, 1788.40, 0.50),
         ("B4", 6985.60, 2160.15, 0.45), ("B5", 2210.00, 598.30, 0.38)]
TR = sum(b[1] for b in bands)
TG = sum(b[2] for b in bands)
e02 = {"total_retail": TR, "total_gp": TG, "overall_gp_pct": TG / TR * 100, "bands": []}
chk = [N("total_retail", TR), N("total_gp", TG), N("overall_gp_pct", TG / TR * 100, 0.01)]
for name, r, g, t in bands:
    sf = max(0.0, t * r - g)
    e02["bands"].append({"band": name, "gp_pct": g / r * 100, "contribution_pp": g / TR * 100, "shortfall": sf})
    sel = f"bands[band={name}]"
    chk += [N(sel + ".gp_pct", g / r * 100, 0.01), N(sel + ".contribution_pp", g / TR * 100, 0.01),
            N(sel + ".shortfall", sf, 0.01)]
largest = max(e02["bands"], key=lambda b: b["shortfall"])["band"]
e02["largest_shortfall_band"] = largest
chk.append(E("largest_shortfall_band", largest, w=2))
table = "\n".join(f"| {n} | {r:.2f} | {g:.2f} | {int(t * 100)}% |" for n, r, g, t in bands)
item("E02", "Cost-band contribution and shortfall", f"""
Product sales by cost band for one month:

| Band | Retail ($) | GP ($) | Target GP% |
|---|---:|---:|---:|
{table}

Compute (from unrounded values; report to 2 decimals):
- total_retail, total_gp, overall_gp_pct (= total_gp / total_retail × 100)
- for each band: gp_pct (= GP / retail × 100), contribution_pp (= band GP / total_retail × 100), shortfall (= max(0, target × retail - GP), dollars)
- largest_shortfall_band

Return JSON with bands in table order:
{{"total_retail":0,"total_gp":0,"overall_gp_pct":0,"bands":[{{"band":"B1","gp_pct":0,"contribution_pp":0,"shortfall":0}}],"largest_shortfall_band":"..."}}
""", e02, chk)

# ---------------------------------------------------------------- E03
cost = 62.40
cr = cost / (1 - 0.48)
mr = cost * 1.48
e03 = {"correct_retail": cr, "markup_retail": mr, "markup_gp_pct": (mr - cost) / mr * 100,
       "profit_lost_per_unit": (cr - cost) - (mr - cost), "multiplier_for_48pct_margin": 1 / 0.52}
item("E03", "Margin vs. markup", """
A product costs $62.40. The company's target is a 48 % gross margin (GP / retail). A sales rep instead prices it at cost × 1.48.

Compute (round currency to cents and percentages to 2 decimals only at the end):
- correct_retail: retail price giving exactly 48 % margin
- markup_retail: cost × 1.48
- markup_gp_pct: the actual margin at markup_retail
- profit_lost_per_unit: GP at correct_retail minus GP at markup_retail
- multiplier_for_48pct_margin: the cost multiplier that yields 48 % margin (4 decimals)

Return JSON:
{"correct_retail":0,"markup_retail":0,"markup_gp_pct":0,"profit_lost_per_unit":0,"multiplier_for_48pct_margin":0}
""", e03, [N("correct_retail", cr, 0.01), N("markup_retail", mr, 0.01), N("markup_gp_pct", e03["markup_gp_pct"], 0.01),
           N("profit_lost_per_unit", e03["profit_lost_per_unit"], 0.01), N("multiplier_for_48pct_margin", 1 / 0.52, 0.0002)])

# ---------------------------------------------------------------- E04
net = 140 / 0.55
lst = net / 0.9
naive_net = net * 0.9
e04 = {"required_net_price": net, "required_list_price": lst,
       "naive_net_price": naive_net, "naive_margin_pct": (naive_net - 140) / naive_net * 100}
item("E04", "Pricing through a customer discount", """
A product costs $140.00. A contract customer always receives 10 % off the list price. The company needs 45 % gross margin on the discounted (net) price.

Compute (unrounded internally, report to 2 decimals):
- required_net_price: net price giving exactly 45 % margin
- required_list_price: list price that becomes required_net_price after the 10 % discount
- naive_net_price: the net price if the sales rep mistakenly sets the list price equal to required_net_price and then applies the discount
- naive_margin_pct: margin on naive_net_price

Return JSON:
{"required_net_price":0,"required_list_price":0,"naive_net_price":0,"naive_margin_pct":0}
""", e04, [N(k, v, 0.01) for k, v in e04.items()])

# ---------------------------------------------------------------- E05
e05 = {"efficiency_pct": 51.5 / 42 * 100, "effective_rate_per_billed_hour": 7210 / 51.5,
       "effective_rate_per_worked_hour": 7210 / 42, "labor_cost": 42 * 34.0, "labor_gp": 7210 - 42 * 34,
       "labor_gp_pct": (7210 - 42 * 34) / 7210 * 100}
item("E05", "Billing efficiency and labor GP", """
In one week a consultant worked 42.0 hours on fixed-fee client jobs, which are billed at standard hours totalling 51.5 billed hours. Labor revenue for those jobs was $7,210.00. The consultant is paid $34.00 per worked hour (ignore other costs).

Compute:
- efficiency_pct: billed / worked × 100
- effective_rate_per_billed_hour: labor revenue / billed hours
- effective_rate_per_worked_hour: labor revenue / worked hours
- labor_cost
- labor_gp: labor revenue - labor_cost
- labor_gp_pct

Return JSON:
{"efficiency_pct":0,"effective_rate_per_billed_hour":0,"effective_rate_per_worked_hour":0,"labor_cost":0,"labor_gp":0,"labor_gp_pct":0}
""", e05, [N(k, v, 0.01) for k, v in e05.items()])

# ---------------------------------------------------------------- E06
pgp = 48000 * 0.38
lgp = 52000 * 0.72
need_parts_pct = (0.58 * 100000 - lgp) / 48000 * 100
e06 = {"product_gp": pgp, "service_gp": lgp, "blended_gp_pct": (pgp + lgp) / 1000, "required_product_gp_pct": need_parts_pct,
       "additional_product_gp_needed": 0.58 * 100000 - lgp - pgp}
item("E06", "Blended GP target", """
Monthly sales: products $48,000 at 38 % GP; services $52,000 at 72 % GP.

Compute:
- product_gp, service_gp (dollars)
- blended_gp_pct: total GP / total sales × 100
- required_product_gp_pct: the product GP% needed for a 58 % blended GP if both sales figures and the service GP% stay the same
- additional_product_gp_needed: extra product GP dollars needed to reach 58 % blended

Return JSON:
{"product_gp":0,"service_gp":0,"blended_gp_pct":0,"required_product_gp_pct":0,"additional_product_gp_needed":0}
""", e06, [N(k, v, 0.01) for k, v in e06.items()])
