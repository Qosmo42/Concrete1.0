# Sponsor and partner management

Open **Sponsor & Partner** in the administrator sidebar and select an edition. A verified administrator with confirmed Fortify two-factor authentication can manage its records.

The homepage separately displays the owner-supplied SMP Budi Mulia Dua logo as a static **Supported by** acknowledgement. Sponsorship and media partner slots say that information is forthcoming until the corresponding published partner categories are available. The static acknowledgement does not create a partner record or bypass the administrator publication workflow.

1. Add a category, select its logo size and set its display order. Enter approved category names such as Presented By, Main Sponsor, Gold Sponsor, Silver Sponsor, Bronze Sponsor, Supported By, Media Partner or Community Partner. Names and sizes are editable per edition.
2. Add the partner's approved name, logo, category and display order. The description and HTTP or HTTPS website are optional. Check the on-page preview and save as a draft until the organizer approves publication.
3. Enable **Publikasikan partner** and save. The public homepage and logo endpoint both require the current published edition, an active category and a published partner. Equal orders are resolved by record ID. Size sets visual emphasis independently of order.
4. Filter by name, status or category. Use **Edit partner** to replace a logo or withdraw publication. Deactivating a category hides all of its members. Deleting a partner requires confirmation. Move its members before deleting a category.

## Storage and database

The additive migration creates `partnership_categories` and `event_partners`. A composite foreign key ties each category assignment to the same edition. Both tables use internal IDs. The feature does not need public partner slugs. Review and apply the migration in an authorized release before switching application code.

JPEG, PNG and WebP uploads must pass extension, MIME, byte and image dimension checks. Defaults are 2048 KiB and 3000 pixels per side. Configure them with `PARTNER_LOGO_MAX_KB` and `PARTNER_LOGO_MAX_DIMENSION` within the PHP and proxy body limits. The separate local disk at `storage/app/partner-logos` needs persistent storage across releases and backup alongside the database. Do not symlink it to the web root. Authorized routes serve raster responses with no-store and nosniff headers. The original client filename is discarded.

Replacement writes a new random filename before changing the database. The mutation and audit commit together. On a failed database write the replacement is discarded. After a successful update or deletion the former file is removed. A filesystem outage during cleanup may leave an unreferenced file on this disk. Reconcile against database references before manual removal. Audit metadata records publication or category activation and logo changes without file paths or document data.
