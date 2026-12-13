# Uniflow

Voice-first bus ticketing. The passenger says where they are going in their own language, the conductor confirms with one tap.

Built by team Vision Quest for India Runs on Voice (Scaler × Wispr Flow).

**Live:** https://uniflow-ticket.vercel.app (with Sarvam speech). Allow the microphone, tap Speak and say “Silk Board ge eradu ticket”.

## Run it

```bash
docker compose up
```

Open http://localhost:3000. No keys and no `.env` file are needed.

Without Docker: `node server.js` (Node 20 or newer, no packages to install). Tests: `npm test`.

## Try it

1. Tap **Speak** and say "Silk Board ge eradu ticket". Chrome or Edge on `localhost` will ask for the microphone.
2. No microphone? Tap a phrase under "Tap what a passenger might say", or type in the listening box.
3. Move the bus with the slider and tap "hospital ke paas ek ticket" again. At Majestic it asks which hospital. Further along, the ones behind the bus drop out.
4. Switch the route in the demo panel to try 500-D, the Vajra AC V-500D or KBS-1K.

## How it works

| Step | What happens | Code |
|---|---|---|
| Listen | Sarvam (with key), browser speech, or Wispr Flow dictating into the box | `public/app.js`, `public/lib/audio.js` |
| Normalise | Kannada, Hindi, Tamil and Telugu scripts and spellings become comparable sounds | `public/lib/text.js` |
| Understand | Finds place, counts, ticket types and corrections. Ignores other words | `public/lib/understand.js`, `public/lib/lexicon.js` |
| Locate | GPS removes passed stops and maps landmarks to the nearest stop ahead | `public/lib/route.js` |
| Confirm | Reads back in the passenger's language. The conductor decides | `public/lib/i18n.js` |

The confirm screen shows one card per ticket type: man (or adult), half (child), senior, and free for women where the route's state runs a scheme (`fare.womenFree` in the route file: Shakti in Karnataka, Mahalakshmi in Telangana). A free women's ticket is issued only after the conductor taps ✓. The app never guesses gender from a voice. Asking for a stop the bus has passed gets a spoken reply in the passenger's language, telling them to get down at the next stop.

Below 0.75 confidence it never guesses: the conductor picks from up to three stops. After two failures it opens the keypad, so ticketing never stops.

## Real BMTC routes

The machine runs on four real routes, picked in the demo panel: **KBS-3E** (Majestic to Electronic City), **500-D** (Hebbal to Central Silk Board), **V-500D** (the same corridor on a Vajra AC bus, with higher fares and no free travel for women) and **KBS-1K** (Kadugodi to Majestic). Each route file in `public/data/routes/` holds its stops in travel order with English and Kannada names, and BMTC's adult fare for every boarding and drop pair.

`tools/gtfs_extract.py` builds these files from the community [bmtc-gtfs](https://github.com/Vonter/bmtc-gtfs) feed and keeps the spoken names, landmarks and neighbourhoods passengers use:

```bash
py -3 tools/gtfs_extract.py bmtc.zip demo-route.json public/data/routes KBS-3E:1 500-D:1 V-500D:1 KBS-1K:0
```

**Landmarks from OpenStreetMap.** `tools/osm_landmarks.mjs` adds 560 to 720 named places per route (hospitals, colleges, temples, malls, stations, tech parks, parks and offices within walking distance of a stop, with their Kannada names) from [OpenStreetMap](https://www.openstreetmap.org/copyright), so "Jyoti Nivas college" or "Kauvery hospital" leads to the nearest stop ahead. It runs once, ahead of time; the app never looks places up live. Names shared by two far-apart places, names made only of common words, and places named like a stop are left out, and an OpenStreetMap name must sound nearly the same as what was said. Run it again with `node tools/osm_landmarks.mjs` (or `--cached` to rebuild from the saved query results).

**Data credit and licence.** Route, stop and fare data comes from [bmtc-gtfs](https://github.com/Vonter/bmtc-gtfs) by Vonter, sourced from the Namma BMTC app and made available under the [Open Database License (ODbL) 1.0](http://opendatacommons.org/licenses/odbl/1.0/). Some contents are under copyright by BMTC. The route files in `public/data/routes/` are an adapted database and are offered under the same ODbL 1.0 licence. The feed is unofficial and BMTC's own data may be inaccurate. Landmark data © OpenStreetMap contributors, available under the [Open Database License (ODbL) 1.0](https://www.openstreetmap.org/copyright).

`public/data/route.json` is the original hand-made demo route, kept for the parser tests.

## Optional Sarvam key

Copy `.env.example` to `.env` and set `SARVAM_API_KEY`. This adds speech recognition biased towards stops still ahead, natural readback, and stop suggestions for phrases the local parser cannot place. The key stays on the server and `MAX_PAID_CALLS_PER_DAY` caps spending. Without it the app shows "Sarvam key not set" and uses the browser.

## Limits

- Stops and fares come from an unofficial feed of the Namma BMTC app, not from BMTC directly. Concession rates (half, senior) and pass prices are illustrative.
- Payment is not verified. The conductor checks the passenger's screen.
- The near-field gate (Sarvam mode only) separates voices by loudness, not identity.
- Browser speech sends audio to the browser vendor, and Sarvam mode sends it to Sarvam. Uniflow stores no audio.
