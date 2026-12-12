# UniPool ratings service

[`ratings.ts`](ratings.ts) is the file behind ratings in [UniPool](https://www.unipool.dev), a
ride-sharing app for college students, launched at NIT Delhi. I built UniPool with Dilpreet Singh and
Ishita Gupta. The app's repository is private, so this is a copy of the one file I wrote for ratings.

## What it does

After a ride, the app asks you to rate the people you travelled with. This file:

- finds your latest past ride and works out who was on it with you
- leaves out anyone you have already rated
- saves a rating, with a clear message if you have already rated that person for that ride
- loads the reviews and average shown on a profile

It is written in TypeScript and talks to Supabase (PostgreSQL). It will not run on its own, because it
imports the app's database client from `@/config/supabase`.

## What I would improve

- **Save all ratings together.** Each person is saved in a separate request. If the second one fails,
  trying again stops at the first person, who is already rated.
- **Remember a closed popup.** `dismissRideRating` exists, but the screen does not call it, so the popup
  can come back.
- **Skip cancelled rides.** `fetchLatestUnratedRide` does not check whether the ride was cancelled.
- **Stop repeating the co-rider logic.** Three functions here work it out the same way.
- **Add tests**, starting with the cases above.
