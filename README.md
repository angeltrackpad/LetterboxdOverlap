# Watchlist Overlap

Type in your friends' Letterboxd usernames and see every film that's on all of your watchlists. If there aren't any (or you want more options), the next tabs show films on all but one list, and so on, with who has already seen each one.

It's one small Node server with no dependencies. The server reads public Letterboxd pages, and the page in `public/index.html` does the matching.

## Run it on your computer

1. Install Node.js 18 or newer from https://nodejs.org (check with `node --version`).
2. In this folder, run:

   ```
   node server.js
   ```

3. Open http://localhost:3000

That's it. Press Ctrl+C in the terminal to stop it.

## Put it online so friends can use it

Any host that runs Node works. One free option is Render:

1. Put this folder in a GitHub repository.
2. On https://render.com, choose **New → Web Service** and pick the repository.
3. Set **Start command** to `node server.js` and pick the **Free** instance type. Leave the build command empty.
4. Render gives you a URL like `https://watchlist-overlap.onrender.com`.

On Render's free plan the site goes to sleep after 15 minutes of no use, so the first visit after a while takes about a minute to wake up.

## How it gets the data

- **Watchlists:** reads every page of `letterboxd.com/USERNAME/watchlist/`. A watchlist of 2,600 films takes about 3 seconds.
- **Who has seen a film:** Letterboxd blocks automated access to most pages of a person's watched films, so the server reads the first page (their 72 most recent) and then checks the near-miss films one at a time at `letterboxd.com/USERNAME/film/SLUG/`, which exists only if they've logged that film. Films someone marked as watched without ever logging them can't be detected, so those show as "hasn't seen."
- **Posters:** each film's poster is looked up from its Letterboxd page the first time it's shown, then remembered in `posters.json` (created automatically) so it's only looked up once.
- Requests are limited to 4 at a time, retried when Letterboxd says it's busy, and remembered for 30 minutes.

Private watchlists can't be read. That person can click **Export watchlist** on their Letterboxd watchlist page and you can load the .csv with **Load file** on their ticket.

If Letterboxd changes its page layout, the parsing lives in `parsePage()` in `server.js`.
