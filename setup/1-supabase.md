# Setup 1: Supabase (the database and video storage)

About 10 minutes. Free. Menu names can move a little; if a button isn't where it says, tell Claude what you see.

## A. Make the account and project
1. Go to https://supabase.com and click **Start your project**.
2. Click **Continue with GitHub** (make a free GitHub account if you don't have one; you'll need it later anyway) or sign up with email.
3. If asked for an organization, name it anything (for example `autopilot`), plan **Free**, click **Create organization**.
4. Click **New project**.
5. Project name: `autopilot`.
6. Database password: click **Generate a password**, then save it in your password manager. (Claude never needs it.)
7. Region: pick the one closest to you.
8. Click **Create new project** and wait about 2 minutes until the dashboard appears.

## B. Create the tables (one paste)
1. Tell Claude **"copy the database code"**. Claude puts it on your clipboard.
2. In the left sidebar click **SQL Editor**.
3. Click into the big empty box, press **Cmd+V** to paste.
4. Click **Run** (bottom right). You should see **Success. No rows returned**.
   - If a box asks about "destructive operations" or "new tables without RLS", click **Run this query**.

## C. Make your login (only you can get in)
1. In the left sidebar click **Authentication**, then **Users**.
2. Click **Add user**, then **Create new user**.
3. Type your email and a password you'll remember. Tick **Auto Confirm User**. Click **Create user**.
   (The first login you create becomes the owner automatically.)
4. In the Authentication menu click **Sign In / Providers**.
5. Turn **off** "Allow new users to sign up". Click **Save**.

## D. Give Claude two public values
1. Click the **Connect** button at the top of the page (or **Project Settings → API Keys**).
2. Copy the **Project URL** (looks like `https://abcd1234.supabase.co`).
3. Copy the **Publishable key** (starts with `sb_publishable_`).
4. Paste both into the chat.

These two are safe to share: the database only opens for your login.
Do **not** paste the **secret** key or your passwords into the chat. The secret key goes into GitHub later, and Claude will show you where.
