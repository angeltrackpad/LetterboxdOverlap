# Watchlist Overlap

Type in your friends' Letterboxd usernames and see every film that's on all of your watchlists. If there aren't any (or you want more options), the next tabs show films on all but one list, and so on, with who has already seen each one.

No dependencies. The code in `lib/letterboxd.js` reads public Letterboxd pages; `api/` holds the three endpoints (watchlists, seen checks, posters); `public/index.html` is the page and does the matching. `server.js` runs it all on your own computer.

## Run it on your computer

1. Install Node.js 18 or newer from https://nodejs.org (check with `node --version`).
2. In this folder, run:

   ```
   node server.js
   ```

3. Open http://localhost:3000

That's it. Press Ctrl+C in the terminal to stop it.

## Put it online with Vercel

The repo is set up for Vercel: `public/` is the page, and each file in `api/` runs as a Vercel function.

1. Sign in at https://vercel.com with your GitHub account.
2. Click **Add New → Project**, find **LetterboxdOverlap** and click **Import**.
3. Leave every setting as it is (Framework Preset: **Other**) and click **Deploy**.
4. Vercel gives you a link like `https://letterboxd-overlap.vercel.app`.

After that, every push to the `main` branch on GitHub redeploys the site automatically.

Letterboxd sometimes blocks requests from cloud servers. Watchlists loaded fine from a cloud server in testing, but if the live site can't load lists, running it on your own computer still works.

## How it gets the data

- **Watchlists:** reads every page of `letterboxd.com/USERNAME/watchlist/`. A watchlist of 2,600 films takes about 3 seconds.
- **Who has seen a film:** Letterboxd blocks automated access to most pages of a person's watched films, so the server reads the first page (their 72 most recent) and then checks the near-miss films one at a time at `letterboxd.com/USERNAME/film/SLUG/`, which exists only if they've logged that film. Films someone marked as watched without ever logging them can't be detected, so those show as "hasn't seen."
- **Posters:** each film's poster is looked up from its Letterboxd page the first time it's shown, then remembered in `posters.json` (created automatically when running locally; on Vercel, Vercel's cache does this) so it's only looked up once.
- Requests are limited to 4 at a time, retried when Letterboxd says it's busy, and remembered for 30 minutes.

Private watchlists can't be read. That person can click **Export watchlist** on their Letterboxd watchlist page and you can load the .csv with **Load file** on their ticket.

If Letterboxd changes its page layout, the parsing lives in `parsePage()` in `lib/letterboxd.js`.
