# Step 2: control room on your phone + automatic posting

You only create accounts, log in and press buttons. Claude does the rest.
Each platform has its own age rule for accounts and developer tools. Use accounts you're allowed to have.

## A. GitHub (runs everything in the cloud and hosts the control room for your phone)
1. Go to github.com and click **Sign up**. Make a free account.
2. Tell Claude "GitHub done".
3. Claude will ask you to type one line in this chat: `! gh auth login`. Press Enter at each question and pick **Login with a web browser**.
4. A code appears. Your browser opens; paste the code and click **Authorize**.
5. Claude then uploads the project, saves your keys as GitHub secrets (they're never shown) and sends you the control room link.
6. On your phone, open the link and sign in.
   - iPhone: tap **Share**, then **Add to Home Screen**.
   - Android: tap **⋮**, then **Add to Home screen**.

## B. YouTube Shorts
1. Go to console.cloud.google.com and sign in with the Google account that owns your YouTube channel.
2. Click **Select a project**, then **New project**. Name it "autopilot" and click **Create**.
3. Search **YouTube Data API v3**, then click **Enable**.
4. Go to **APIs & Services**, then **OAuth consent screen**. Choose **External**, fill in the app name and your email, and click **Save** until it's done. Under **Test users**, add your own email.
5. Go to **Credentials**, then **Create credentials**, then **OAuth client ID**, then **Desktop app**, then **Create**.
6. Click **Download JSON**. Tell Claude the file's name in Downloads; Claude reads the file and finishes the login with you.

Note: Google keeps uploads from new apps **private** until the app passes Google's free API audit. Claude fills in that form; you press submit.

## C. Instagram Reels
1. In the Instagram app, go to **Settings**, then **Account type and tools**, then **Switch to professional account**, then **Creator**.
2. Go to developers.facebook.com and click **Get started**. Then **My Apps**, then **Create app**, then **Other**, then **Business**.
3. Add the product **Instagram**, then **API setup with Instagram login**.
4. Click **Add account** and log in to your Instagram.
5. Click **Generate token** next to your account and copy it.
6. Paste it into `.env` in TextEdit as `IG_ACCESS_TOKEN=` (never into chat). Put the number shown next to your account as `IG_USER_ID=`.

## D. TikTok
1. Go to developers.tiktok.com, then **Manage apps**, then **Connect an app**.
2. Add the **Content Posting API** product, with **Direct Post** switched on.
3. Copy **Client key** and **Client secret** into `.env` as `TT_CLIENT_KEY=` and `TT_CLIENT_SECRET=`.
4. Tell Claude. Claude opens the login link; you click **Authorize**.

Note: TikTok only allows **private** posts until it approves the app (its audit). Claude fills in that form; you press submit.

## What happens after
- Every morning the factory writes and renders the day's reels. They appear in **Queue**.
- You press **Approve**, **Another** or **Deny**. Nothing is ever posted without your Approve.
- Every 15 minutes the robot posts approved reels whose time has come, with the AI label on. The **Live** tab shows each step as it happens, with links.
