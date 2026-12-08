# Reviews backend (Supabase)

The "Peer review" section reads approved reports and accepts new ones through Supabase's REST API.
Nothing is shown until you approve it.

## Setup

1. Create a project at supabase.com (the free plan is enough).
2. Open **SQL Editor**, paste all of `supabase/reviews.sql` and run it. It is safe to run again.
3. Open **Project Settings > API** and copy two values:
   - **Project URL** (looks like `https://abcd1234.supabase.co`)
   - **anon public** key. This one is public by design. Never copy the `service_role` key anywhere.
4. In the GitHub repo open **Settings > Secrets and variables > Actions > Variables** and add two
   **repository variables** (not secrets):
   - `SUPABASE_URL` = the Project URL
   - `SUPABASE_ANON_KEY` = the anon public key
5. Re-run the "Deploy to GitHub Pages" workflow (or push to main). The build reads them as
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

For local work, put the same two `VITE_` values in a `.env.local` file (it is not committed).
Without them the section shows "Reviews open soon" and hides the form.

## Approving a review

1. Open **Table Editor > reviews**. New reports have `approved = false`.
2. Read it. To publish, set `approved` to `true` and save. It shows up on the site straight away.
3. To remove one, delete the row (only you can; visitors cannot edit or delete).

## What visitors can and cannot do

- Insert a review, only with `approved = false`, and only the visitor-facing columns.
- Read approved reviews through the `reviews_public` view (no `approved` column).
- Nothing else: no reading pending rows, no update, no delete.
- More than 20 pending reviews in an hour makes new inserts fail until things calm down.
