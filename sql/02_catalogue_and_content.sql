-- Theme 2 - Catalogue and content
--
-- What the store sells: artists, albums, tracks, genres and formats, and how much of it earns.
-- Every query is introduced by a "-- name: <label>" line. scripts/run_queries.py
-- runs them in order and writes one CSV per query into results/.

-- name: catalogue_size
-- Question: how big is the catalogue, in tracks, albums, artists, genres and composers?
-- Why it matters: the denominator for every "how much of the catalogue sells" question.
SELECT
    (SELECT COUNT(*) FROM Track)                                    AS tracks,
    (SELECT COUNT(*) FROM Album)                                    AS albums,
    (SELECT COUNT(DISTINCT ArtistId) FROM Album)                    AS artists_with_albums,
    (SELECT COUNT(*) FROM Artist)                                   AS artists,
    (SELECT COUNT(*) FROM Genre)                                    AS genres,
    (SELECT COUNT(DISTINCT Composer) FROM Track
      WHERE Composer IS NOT NULL AND TRIM(Composer) <> '')          AS composers;

-- name: track_profile
-- Question: how long is the average track, and how large is it?
-- Why it matters: storage and delivery cost per sale scale with these two numbers.
SELECT
    ROUND(AVG(Milliseconds) / 60000.0, 2)  AS avg_minutes,
    ROUND(AVG(Bytes) / 1048576.0, 2)       AS avg_megabytes
FROM Track;

-- name: revenue_by_genre
-- Question: which genres earn the most?
-- Why it matters: buying and promoting catalogue is a genre decision before it is an artist decision.
SELECT
    g.Name                                            AS genre,
    COALESCE(SUM(il.Quantity), 0)                     AS units_sold,
    ROUND(COALESCE(SUM(il.UnitPrice * il.Quantity), 0), 2) AS revenue
FROM Genre g
LEFT JOIN Track t        ON t.GenreId = g.GenreId
LEFT JOIN InvoiceLine il ON il.TrackId = t.TrackId
GROUP BY g.GenreId, g.Name
ORDER BY revenue DESC;

-- name: revenue_by_artist
-- Question: which artists earn the most?
-- Why it matters: identifies the catalogue worth featuring, and where to negotiate.
SELECT
    ar.Name                                           AS artist,
    COALESCE(SUM(il.Quantity), 0)                     AS units_sold,
    ROUND(COALESCE(SUM(il.UnitPrice * il.Quantity), 0), 2) AS revenue
FROM Artist ar
LEFT JOIN Album al       ON al.ArtistId = ar.ArtistId
LEFT JOIN Track t        ON t.AlbumId = al.AlbumId
LEFT JOIN InvoiceLine il ON il.TrackId = t.TrackId
GROUP BY ar.ArtistId, ar.Name
ORDER BY revenue DESC
LIMIT 10;

-- name: revenue_by_media_type
-- Question: how much revenue comes from each file format?
-- Why it matters: format drives delivery cost, so a format that sells well and costs little is worth pushing.
SELECT
    m.Name                                            AS media_type,
    COUNT(DISTINCT t.TrackId)                         AS tracks,
    COALESCE(SUM(il.Quantity), 0)                     AS units_sold,
    ROUND(COALESCE(SUM(il.UnitPrice * il.Quantity), 0), 2) AS revenue
FROM MediaType m
LEFT JOIN Track t        ON t.MediaTypeId = m.MediaTypeId
LEFT JOIN InvoiceLine il ON il.TrackId = t.TrackId
GROUP BY m.MediaTypeId, m.Name
ORDER BY revenue DESC;

-- name: unsold_tracks_summary
-- Question: how much of the catalogue has never sold?
-- Why it matters: dead catalogue still costs to host and license, and is the cheapest thing to discount.
SELECT
    (SELECT COUNT(*) FROM Track)                                    AS tracks_total,
    (SELECT COUNT(DISTINCT TrackId) FROM InvoiceLine)               AS tracks_sold,
    (SELECT COUNT(*) FROM Track)
        - (SELECT COUNT(DISTINCT TrackId) FROM InvoiceLine)         AS tracks_never_sold,
    ROUND(
        ((SELECT COUNT(*) FROM Track)
          - (SELECT COUNT(DISTINCT TrackId) FROM InvoiceLine)) * 100.0
        / (SELECT COUNT(*) FROM Track), 1)                          AS pct_never_sold;

-- name: unsold_tracks_by_genre
-- Question: where in the catalogue does the unsold stock sit?
-- Why it matters: turns "a lot of tracks never sell" into a list of genres to fix first.
SELECT
    g.Name  AS genre,
    COUNT(*) AS tracks_never_sold
FROM Track t
JOIN Genre g ON g.GenreId = t.GenreId
LEFT JOIN InvoiceLine il ON il.TrackId = t.TrackId
WHERE il.InvoiceLineId IS NULL
GROUP BY g.GenreId, g.Name
ORDER BY tracks_never_sold DESC;

-- name: playlist_track_counts
-- Question: how many tracks does each playlist hold?
-- Why it matters: playlists are how the catalogue is merchandised, and a playlist of 3,000 tracks
-- is a different product from one of 3.
SELECT
    p.PlaylistId  AS playlist_id,
    p.Name        AS playlist,
    COUNT(pt.TrackId) AS tracks
FROM Playlist p
LEFT JOIN PlaylistTrack pt ON pt.PlaylistId = p.PlaylistId
GROUP BY p.PlaylistId, p.Name
ORDER BY tracks DESC, playlist;

-- name: albums_per_artist
-- Question: which artists hold the most albums?
-- Why it matters: a deep artist is cheaper to promote than several shallow ones.
SELECT
    ar.Name       AS artist,
    COUNT(*)      AS albums
FROM Album al
JOIN Artist ar ON ar.ArtistId = al.ArtistId
GROUP BY ar.ArtistId, ar.Name
ORDER BY albums DESC, artist
LIMIT 10;
