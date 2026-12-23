# ZOE StockBook v0.1

Inventory companion for [MotionScan](https://github.com/PrepTech79/MotionScan).
Iain Williams — Zenith Obsolete Engineering (ZOE). MIT-licensed original code.
Experimental first release; offline tests pass, physical F5m and live lookup
validation pending.

## Install

On Lubuntu, from the directory containing the package:

```sh
sudo apt install ./zoe-stockbook_0.1-1_all.deb
zoe-stockbook
```

Or launch **ZOE StockBook** from the application menu. No superuser privileges
are needed for the application itself. The existing MotionScan installation
and scanner button mapping are left untouched.

## Use

- Tap **Scan** and present a code. This invokes the installed MotionScan
  helper with its existing restricted sudo permission, using the hand-installed
  helper first if both versions are present. No new sudo rule is created.
- Alternatively, tap the Barcode box and use the original hardware scanner
  button (keyboard wedge). A complete valid GTIN is looked up after a brief
  typing pause. For a custom identifier, QR text or manual code, press Enter
  or tap Look up.
- If the code is already saved, the local record is shown without an online
  request. Otherwise the selected provider is consulted for a valid GTIN.
- Review the suggested description/brand, enter quantity, location, GBP unit
  price and notes. Use +1/-1 to adjust the editable count and Save item to
  persist it. Nothing is added to stock automatically on a scan.
- Double-click a saved row to edit. Search by code, description, brand or
  location. Delete requires confirmation; stock can instead be set to zero.
- Export CSV to open in LibreOffice. Import the barcode column as text to
  preserve leading zeroes. Source attribution is included. Potential formula
  strings are prefixed with an apostrophe in CSV output.

Only one record per barcode, one location per record, integer quantities and
GBP unit prices are supported in v0.1. This is a local stock register, not
a multi-user warehouse system or an accounting package.

## Data and backup

SQLite file: `~/.local/share/zoe-stockbook/inventory.sqlite3` (or
`$XDG_DATA_HOME/zoe-stockbook/inventory.sqlite3`). Close StockBook before
copying the file for backup. A normal package uninstall does not delete it.
Do not put your inventory file, customer information or purchase details
in the public source repository.

## Lookup providers

Select **Offline** to disable Internet lookups. Default is **Open Facts**.
**UPCitemdb** can be selected for general merchandise. Only a checksum-valid
8/12/13/14-digit GTIN from an unknown record is sent; no notes, location, prices
or quantities are sent. Even a valid private code could identify an internal
item, so use Offline for confidential inventory. QR URLs are never opened and
arbitrary text is not submitted.

Open Facts uses the Open Food Facts universal product endpoint with
`product_type=all`; coverage includes food, beauty, pet and other products.
See [API documentation](https://openfoodfacts.github.io/documentation/docs/Product-Opener/v2/products/get-product-by-code/)
and [data licence](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/).
Provider data is under its own ODbL terms, not the application's MIT licence.
The application retains the source label on a saved record. Review the
provider's terms before redistributing imported product data.

UPCitemdb uses its trial lookup endpoint (no API key required at the time of
development; published free-plan limits apply, currently 100 combined requests
per day). See [API docs](https://www.upcitemdb.com/api) and
[provider terms](https://www.upcitemdb.com/terms). Confirm the terms are
appropriate for your use before choosing this provider. No bulk downloads or
automatic repeated retries. Product metadata is not bundled with the plugin.
Lookup results can be wrong or unavailable: check packaging before saving.
A connection failure simply leaves the record open for manual input.

## Developer integration

This is an external companion plugin, not an in-process MotionScan extension.
It calls the stable helper contract (no arguments, stdout = decoded printable
text, exit status 0/2/3 = success/timeout/busy); the keyboard-wedge route
also works independently. No direct embedded-controller or serial code is
duplicated. Existing MotionScan raw-I/O / kernel-lockdown requirements still
apply when using its integrated hardware.

Repository layout: `plugins/stockbook/`. From the plugin directory:

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -v
./build.sh
python3 stockbook.py
```

Build requires Python 3 and dpkg-deb. GUI requires Tk and a graphical desktop.
Tests use temporary SQLite files, simulated scanner output and mocked API
responses; they do not access the scanner or make network calls.
