import { createDatabase } from './db.js';
import { createApp } from './app.js';
import { syncWithGoogleSheet } from './sheetsSync.js';
import { syncAllToFirebase } from './firebaseSync.js';

const PORT = Number(process.env.PORT || 4000);
const db = createDatabase();
const app = createApp(db);

app.listen(PORT, '0.0.0.0', () => {
  console.log(
    `Big Boss Digital Marketing API running at http://localhost:${PORT}`
  );

  // Run initial 2-way Google Sheet sync and keep syncing every 20 seconds
  const runAutoSync = () => {
    const row = db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('googleSheetAutoSync') as { value: string } | undefined;
    if (row?.value === 'true') {
      syncWithGoogleSheet(db).catch((err) =>
        console.warn('Auto Google Sheet sync error:', err)
      );
    }
  };

  setTimeout(runAutoSync, 1500);
  setInterval(runAutoSync, 20_000);

  // Keep Firebase Firestore continuously synced
  const runFirebaseSync = () => {
    syncAllToFirebase(db).catch((err) =>
      console.warn('Auto Firebase sync error:', err)
    );
  };
  setTimeout(runFirebaseSync, 2500);
  setInterval(runFirebaseSync, 30_000);
});
