# Peri Peri Prep, Supabase, and Vercel

This version keeps your existing browser UI and syncs the full dataset through a Vercel serverless endpoint.

## Environment variables in Vercel

Add these in Project Settings > Environment Variables:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

## What to run in Supabase

Run the SQL file `peri_prep_supabase_schema_and_seed.sql` once in the SQL editor.

That script:

1. Creates the `peri_prep_guests` table
2. Creates the `peri_prep_recipes` table
3. Adds the `peri_prep_replace_all_data(jsonb)` sync function
4. Seeds your existing backup data into the new tables

## Deploy flow

1. Run the SQL script in Supabase
2. Add the two Vercel env vars
3. Deploy this project to Vercel
4. Open the app once and verify data loads from Supabase

## Notes

- The browser now calls `/api/bootstrap`
- The Vercel function writes to Supabase with the server side service role key
- The app still keeps localStorage as a fallback, but Supabase becomes the shared source once the endpoint is live
- `server.js`, `db-server.js`, and `recipes.db` are legacy local options and are not needed for the Vercel plus Supabase path
