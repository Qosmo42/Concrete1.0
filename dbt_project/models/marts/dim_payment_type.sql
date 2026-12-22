-- Dimension: payment types, from a small seed CSV kept in git.

select
    payment_type_id,
    payment_type_name
from {{ ref('payment_types') }}
