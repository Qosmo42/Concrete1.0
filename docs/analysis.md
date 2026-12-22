# Chinook Database Analysis

Organising the database structure, the performance indicators and the query snapshots.

## Executive summary

The Chinook database belongs to a digital media store and is made up of 11 related tables. It covers the whole workflow, from managing artists, albums and audio tracks, through playlists, to customers, employees, invoices and sales details. This document organises the results and the queries into four themes, keeping the query snapshots from the original SQL file.

## Key indicators

| Indicator | Result |
| --- | --- |
| Invoices | 412 invoices |
| Units sold | 2,240 units |
| Average units per invoice | 5 units |
| Albums | 347 albums |
| Artists with registered albums | 204 artists |
| Unique composers | 852 composers |
| Average track duration | 6.56 minutes |
| Average track size | 31.96 MB |
| Employees | 8 employees |

## The four themes

| Theme | Section | Queries |
| --- | --- | --- |
| 1 | Sales and billing | `sql/01_sales_and_billing.sql` |
| 2 | Catalogue and audio content | `sql/02_catalogue_and_content.sql` |
| 3 | Playlists | `sql/02_catalogue_and_content.sql` (`playlist_track_counts`) |
| 4 | Customers and human resources | `sql/03_customers.sql`, `sql/04_employees_and_support.sql` |

## 1. Sales and billing

This theme measures sales volume, its geographic distribution, and the movement of units sold.

- **Invoice** records the invoice number, the customer, the date, the billing country and city, and the total. It holds 412 invoices.
- **InvoiceLine** links each invoice to the tracks sold, with the quantity and the unit price.
- Total units sold is 2,240 units, an average of 5 units per invoice.
- The United States leads sales with a total of $523.06 across 91 invoices, followed by Canada and then France.
- Price details show two main price points: $0.99 and $1.99.

**Analytical significance:** joining InvoiceLine to Invoice allows revenue analysis by country, date and product, and helps compare invoice counts with sales value.

Queries in `sql/01_sales_and_billing.sql`: `revenue_by_country`, `revenue_share_by_country`, `us_sales_by_state`, `monthly_revenue`, `units_and_revenue_by_price`, `store_totals`, `invoice_value_bands`.

## 2. Catalogue and audio content

This theme covers the product side of the store: the content it sells, whose relationships start from the artist, to the album, to the track.

- **Artist** holds the names of artists and bands. There are 204 artists with registered albums.
- **Album** holds 347 albums linked to artists.
- **Track** is the central content table, and holds the name, duration, size, composer and price.
- **Genre** classifies the tracks, for example Rock, Latin and Metal.
- **MediaType** defines the audio or video file format, for example MPEG or AAC.
- Average track duration is 6.56 minutes, average size is about 31.96 MB, and there are 852 unique composers.
- Iron Maiden leads artist revenue with $138.60, followed by U2 and then Metallica.
- Rock leads genre revenue with $826.65.

**Analytical significance:** joining Artist, Album, Track, Genre and InvoiceLine makes it possible to identify the artists and genres that contribute most to revenue, and supports analysis of the products that have not sold.

Queries in `sql/02_catalogue_and_content.sql`: `catalogue_size`, `track_profile`, `revenue_by_genre`, `revenue_by_artist`, `revenue_by_media_type`, `unsold_tracks_summary`, `unsold_tracks_by_genre`, `albums_per_artist`.

## 3. Playlists

- **Playlist** keeps the names of the curated lists, for example 90's Music, Audiobooks and Classical.
- **PlaylistTrack** is a junction table that links tracks to playlists in a many-to-many relationship.
- According to the query results, the two playlists with IDs 1 and 8 lead, with 3,290 tracks each.

**Analytical significance:** this theme shows how tracks are grouped into several playlists, and can be used to understand the organisation of the content and the relationships between tracks and playlists.

Query: `playlist_track_counts` in `sql/02_catalogue_and_content.sql`.

## 4. Customers and human resources

- **Customer** records the customer's details, their geographic location, and the support employee responsible for each customer.
- **Employee** holds the 8 employees, and includes the administrative structure and the sales support staff.
- Helena Holý of the Czech Republic leads the list of highest-spending customers, with a total of $49.62 across 7 invoices.
- Helena Holý's average invoice value is about $7.09.
- Among sales support staff, Jane leads on assigned customers with 21, then Margaret with 20, then Steve with 18.

**Analytical significance:** this theme links customer performance to support staff assignment, which helps analyse spending, average purchase value, and the distribution of the customer base across the team.

Queries: `top_customers_by_spend`, `customer_base_by_country`, `invoices_per_customer`, `spend_summary`, `customers_without_invoices` in `sql/03_customers.sql`; `customers_per_support_rep`, `revenue_per_support_rep`, `employee_directory`, `headcount_summary` in `sql/04_employees_and_support.sql`.

## Note on the queries

The original document keeps the query snapshots from the SQL file as screenshots. In this repository each of them is written out as a clean, commented query that produces the same result, and `scripts/run_queries.py` runs all of them against `data/chinook.sqlite` and writes the output to `results/` as CSV.
