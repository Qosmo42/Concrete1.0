-- Mart: revenue per pickup borough per day, with window functions:
--   * 7-day rolling average revenue per borough
--   * rank of each borough on each day
--   * each borough's share of that day's total revenue

with trips as (

    select
        f.pickup_date,
        z.borough,
        f.total_amount
    from {{ ref('fct_trips') }} as f
    join {{ ref('dim_zone') }} as z on f.pickup_zone_id = z.zone_id

),

daily as (

    select
        pickup_date,
        borough,
        count(*)                    as trips,
        round(sum(total_amount), 2) as revenue
    from trips
    group by pickup_date, borough

)

select
    pickup_date,
    borough,
    trips,
    revenue,
    round(avg(revenue) over (
        partition by borough
        order by pickup_date
        rows between 6 preceding and current row
    ), 2)                                                           as revenue_7d_avg,
    rank() over (partition by pickup_date order by revenue desc)    as revenue_rank_in_day,
    round(revenue / sum(revenue) over (partition by pickup_date), 4) as share_of_day
from daily
