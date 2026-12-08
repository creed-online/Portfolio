# Reviews backend (Supabase)

The "Peer review" section reads approved reports and accepts new ones through Supabase's REST API.
Nothing is shown until you approve it.

## Setup

1. Create a project at supabase.com (the free plan is enough).
2. Open **SQL Editor**, paste all of `supabase/reviews.sql` and run it. It is safe to run again.
3. Open **Project Settings > API** and copy two values:
   - **Project URL** (looks like `https://abcd1234.supabase.co`)
   - the **publishable** key (`sb_publishable_...`), or the legacy **anon** key. Both are public by design.
4. In the GitHub repo open **Settings > Secrets and variables > Actions > Variables** and add two
   **repository variables** (not secrets):
   - `SUPABASE_URL` = the Project URL
   - `SUPABASE_ANON_KEY` = the publishable key (or the legacy anon key). Never use a `service_role` key (or any server-side key) here, or anywhere in this repo.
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

## Good to know

- **The flood guard is global.** It allows about 20 pending reviews per hour across all visitors, not per person. If it trips, new reports fail with a friendly error until the hour rolls over. Approving or deleting pending rows frees room.
- **Deleting junk.** In Table Editor > reviews, tick the rows and delete them. Or run `delete from public.reviews where approved = false and created_at < now() - interval '30 days';` in the SQL editor.
- **Advisor warning.** The Supabase security advisor may flag `security_definer_view` on `reviews_public`. That is expected: the view runs with its owner's rights on purpose, so visitors can read approved rows without any access to the table.
- **Re-running the SQL** does not change CHECK constraints on a table that already exists (`create table if not exists` skips it). To change a limit, drop and re-add that constraint with `alter table`, and update `src/reviews/model.ts` to match.
