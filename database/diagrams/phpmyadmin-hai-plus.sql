INSERT INTO phpmyadmin.pma__pdf_pages (db_name, page_descr)
SELECT 'hai_plus', 'hai_plus'
WHERE NOT EXISTS (
    SELECT 1 FROM phpmyadmin.pma__pdf_pages
    WHERE db_name = 'hai_plus' AND page_descr = 'hai_plus'
);

SET @hai_plus_page = (
    SELECT MIN(page_nr) FROM phpmyadmin.pma__pdf_pages
    WHERE db_name = 'hai_plus' AND page_descr = 'hai_plus'
);

INSERT IGNORE INTO phpmyadmin.pma__table_coords (db_name, table_name, pdf_page_number, x, y) VALUES
    ('hai_plus', 'users', @hai_plus_page, 70, 70),
    ('hai_plus', 'user_consents', @hai_plus_page, 70, 370),
    ('hai_plus', 'audit_logs', @hai_plus_page, 70, 650),
    ('hai_plus', 'programs', @hai_plus_page, 400, 70),
    ('hai_plus', 'program_members', @hai_plus_page, 400, 380),
    ('hai_plus', 'agreements', @hai_plus_page, 400, 700),
    ('hai_plus', 'daily_checkins', @hai_plus_page, 400, 980),
    ('hai_plus', 'weight_entries', @hai_plus_page, 70, 980),
    ('hai_plus', 'progress_photos', @hai_plus_page, 70, 1260),
    ('hai_plus', 'activity_logs', @hai_plus_page, 400, 1260),
    ('hai_plus', 'missions', @hai_plus_page, 740, 70),
    ('hai_plus', 'mission_assignments', @hai_plus_page, 740, 420),
    ('hai_plus', 'mission_submissions', @hai_plus_page, 740, 740),
    ('hai_plus', 'submission_assets', @hai_plus_page, 1080, 740),
    ('hai_plus', 'submission_reviews', @hai_plus_page, 740, 1020),
    ('hai_plus', 'point_rules', @hai_plus_page, 1080, 70),
    ('hai_plus', 'point_transactions', @hai_plus_page, 1080, 360),
    ('hai_plus', 'rewards', @hai_plus_page, 1400, 70),
    ('hai_plus', 'reward_claims', @hai_plus_page, 1400, 360),
    ('hai_plus', 'issued_vouchers', @hai_plus_page, 1710, 360),
    ('hai_plus', 'referral_invites', @hai_plus_page, 1080, 1040),
    ('hai_plus', 'referral_events', @hai_plus_page, 1410, 1040),
    ('hai_plus', 'notifications', @hai_plus_page, 1080, 1320);
