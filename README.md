# NOVIA
Discover More. Shop Better.

## Run the store on Windows

1. Install Node.js 22.13 or newer. Node 24 is recommended.
2. Extract the ZIP to a writable folder.
3. Double-click **Start-NOVIA.cmd**. Keep the terminal open. If your browser does not open, visit http://localhost:4000.
4. Use the account icon to create a shopper account. Browse, select a size, add items and place a cash-on-delivery order.
5. Open http://localhost:4000/#admin in a private browser window for the store manager. The server generates a unique login on first start. Read the two lines in **data/first-login.txt**. After signing in, change the password under My Account and delete that private file. Never share the data folder.

On macOS, Linux or Windows, run `node local.mjs` from this folder. No npm install or external database is needed for this build. Do not open index.html directly. Press Ctrl+C to stop. If the port is occupied, stop the other server or set PORT before starting.

## Walkthrough

- Use Collection for department, style, text, price and rating controls. The home carousel links to departments. Top rated sorts by customer reviews. Before there are ratings it displays featured items.
- Hearts and shopping bags persist locally for guests and merge with the account at sign-in. Choose the product size before adding. Orders require a login. Shipping costs $8 below $120 and is free at or above $120. Prices are in USD. Stock is shared across sizes for each product.
- The only checkout method is cash on delivery. No card fields, online payment code or merchant keys are needed. Shipping status is updated by staff. Use Refresh orders to check it.
- Staff can create, edit and remove products, replace up to four images, feature a piece, update stock, manage customer accounts and roles, read messages and view subscribers. Uploaded photos persist in data/uploads. Contact and newsletter forms save entries for the manager. They do not send emails.
- Test with two browser sessions to keep admin and shopper accounts separate.

## Source and configuration

React components and admin screens are in src/main.jsx. Styles are in public/style.css. The shared NOVIA image is stored as public/novia.jpg. The navigation crops the original bag emblem with CSS. The footer uses the supplied wordmark. catalog.json and copy.json seed the 22 example products on the first run. Edit existing products in Admin. For a fresh demo use a new DATA_DIR. Back up existing data before changes.

The Node and Express API is in server.mjs. An editable development setup uses these commands from the extracted directory.

    npm ci
    npm run build
    npm start

Run npm run build again after JSX or server changes to refresh public/app.js and local.mjs. Run node build-notices.cjs after dependency changes. The Windows launcher runs the prebuilt local.mjs and defaults to port 4000. For custom settings, copy .env.example to .env and use npm start. npm start loads the source server and .env. Optional MongoDB mode uses MONGODB_URI and stores a single store snapshot in the selected database. Uploads still need persistent disk. Switching databases starts a separate store. Local JSON mode saves data/store.json. Sessions are in memory and end at restart. Run only one server per store.

## Verification

Run `node test.mjs` to start an isolated test instance and exercise the compiled API. The script uses a temporary data folder, including its own administrator, and removes that folder on exit.

## Before a client launch

This is a local demonstration with a sample catalog, prices, photos and shipping policy. Replace them with client-approved details, confirm brand and image rights, and add the client's shipping, tax, privacy and returns terms. Review security, backups and access controls before accepting live orders. Use HTTPS, a private data directory, durable session storage and appropriate database collections with atomic stock updates before scaling beyond a single process. MongoDB snapshot mode is intended for small demos. See PHOTOS.txt and THIRD_PARTY.txt for sources and dependency notices.
