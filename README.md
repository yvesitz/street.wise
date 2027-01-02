# street.wise

One button. The story of the place in front of you.

A simple audio guide that runs in the browser: 546 places in four cities, English, no sign-up. Test version, not officially launched.

| City | Places | Link |
| --- | --- | --- |
| Berlin | 151 | `?city=berlin` |
| Cologne | 123 | `?city=cologne` |
| Lisbon | 157 | `?city=lisbon` |
| Boca Raton, Florida | 115 | `?city=boca-raton` |

The beer places in Berlin, Cologne and Lisbon come from [Wegbier](https://wegbier.eu), each with its own story.

## What it does

- **Map**: the red button tells the story of the best place near you. Tap any place to read or hear it
- **Discover**: places marked in blue (fourteen nature places around Boca Raton, eight places in Lisbon) have four or five topics to explore, as tiles. Each has a picture, a short story and something to look for
- **City**: picked by your location, or by hand in the menu at the top
- **Trip**: suggests a tour for the time you have. Add, remove or swap stops
- **Navigate**: the way to the next stop with turns, a short sound on arrival, then its story
- **Favorites**: places you marked with the heart, kept on your device

## How it works

- `index.html`, `app.js`, `weg.js`: the whole app, no build step. `weg.js` holds the trip planner and the routes
- `staedte.json`: the list of cities with their bounds
- One folder per city (`berlin/`, `cologne/`, `lisbon/`, `boca-raton/`):
  - `stadt.json`: map bounds, start point, list of map images, ways of getting around
  - `orte.json`: places with position, outline and topic
  - `geschichten-en.json`: the stories with their sources
  - `themen-en.json` (Boca Raton and Lisbon): the topics of the blue places with text, picture, sources and season. These places have `"mehr": true` in `orte.json`
  - `audio/`: one MP3 per place, paragraph start times in `zeiten.json`. Topics are `<place>-<topic>.mp3`
  - `m/`: map images
  - `index.html`: keeps the old city links working
- `lib/`: map library, font, icons and sounds, all served from here
- `sw.js`: lets the app open without a connection (texts and seen map parts, not audio). Raise its number when files in `m/` or `lib/` change

Optional fields in `orte.json`: `zugang` (where the route ends, for example the ferry dock), `ausflug: false` (never suggested for a trip), `faehre` (north of the latitude `ab` the route leads to the ferry at `pos`) and `hinweis` (one line above the text).
In `stadt.json`, `mehr` names the blue places: `natur` (default, a leaf) or `entdecken` (four tiles). Map images added later go under `16+`, `17+`, then `14+`, `15+`, `16++`, `17++` (only the number counts), so the older ones keep their numbers.

To add a city, add its folder and an entry in `staedte.json`.

The app asks for your location when it opens. The location stays on your device, with one exception: when you plan a trip or navigate, your start point and the stops go to the free [route service](https://routing.openstreetmap.de/about.html) of the OpenStreetMap community, which keeps a server log.
Every change is a pull request and only goes live after approval.

## Try it locally

    python3 -m http.server 8000

Then open http://localhost:8000

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License. Routes by [OSRM](https://project-osrm.org), run by FOSSGIS.
[Leaflet](https://leafletjs.com) (BSD-2-Clause) and [Albert Sans](https://github.com/usted/Albert-Sans) (SIL Open Font License), licences in `lib/`.
Each story names its own sources in the app.

The voice is synthetic: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0), voice "Heart".
