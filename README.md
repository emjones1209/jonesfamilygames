# Family Games Suite

An ad-free web app suite of games for the whole family, optimized for iPad.

## Games
- ✝️ Bible Trivia
- 📜 History Trivia
- 🌍 Geography Trivia
- 🎤 Trivia Night (everyone answers the same questions at once: 2–8 players)
- 🃏 Solitaire (Klondike)
- ♥️ Hearts
- ♠️ Spades
- 🐦 Rook
- ♦️ Euchre
- 🎴 Gin Rummy
- 🎱 Crazy Eights (with draw-twos, skips and reverses: 2–4 players)
- 🎯 Cribbage
- 💍 Pinochle
- ♣️ Canasta (classic partnership)
- 🦶 Hand and Foot (partnership, five decks)
- 🚂 Mexican Train dominoes
- 🔢 Tile Rummy (runs and groups of number tiles, rearranging the table: 2–4 players)
- 🏘️ Tycoon Town (buy streets, build houses, collect rent and trade: 2–4 players)
- 🎲 Yacht Rock (Yahtzee-style)
- 🤥 Liar's Dice (bid, bluff and call: 2–6 players)
- 🚂 Scenic Rails (lay track between national parks to make your secret trips: 2–4 players)
- 🌉 Bridge (Full)
- ⛳ 6-Card Golf
- ⚪ Backgammon (one game, or a match to 3 or 5 with the doubling cube)
- ⚫ Checkers
- 🔴 Four in a Row (drop your discs and line up four: 2 players)
- 🚢 Sea Battle (hide your fleet, then hunt for theirs: 2 players)
- 🔵 Consequence (play a card, claim its square: 2 or 3 players, or 4 as partners)
- ♟️ Chess (with lessons and a coach for beginners)
- 🧙 Magic: The Gathering (ten preconstructed decks, five of one color and five of two, against the computer)
- 🧩 Jigsaw Puzzle (use your own photos!)
- 🐘 Memory Match (find the pairs, with emoji or your own photos: alone, or 2–4 taking turns on one iPad)
- 🀄 Mahjong Solitaire (match the tiles on three layouts; every deal can be cleared)
- 🌸 Garden Match (Candy Crush-style)
- 🧱 Block Puzzle (fit the shapes, fill the lines; no clock)
- 💣 Minesweeper
- 🔢 2048
- 🧮 Sudoku (four levels, hints that explain themselves, and a daily puzzle for the family)
- 📰 Mini Crossword (five by five, with a new one for the family each day)
- 🧩 Word Groups (sort 16 words into four groups; a new puzzle each day, or make your own and send it to the family)
- 🖼️ Nonograms (follow the numbers to find a hidden picture, with hints that explain themselves and a daily picture for the family)
- 🔤 Daily Word (a five-letter word in six guesses, the same for everyone each day)
- 🔍 Word Search (a new theme every day)
- 🔤 Word Tiles (build words across the board: 1–4 players)
- 🎨 Draw and Guess (draw a secret word while the others guess: 3–8 players for points, or 2 as a team against the clock; people only)
- 🕵️ Word Spies (one-word clues, played together: everyone against the game, or ☀️ Sun vs 🌙 Moon teams — people only, no robots)

## Features
- Full user accounts (JWT auth)
- Easy / Medium / Hard AI opponents
- Dad jokes between levels 😄
- PWA — installable to iPad home screen
- "Tell me when someone arrives": send an invite, close the app, and get a notification when your guest joins the table (Web Push; on iPhone/iPad the app must be added to the Home Screen)

## Tech Stack
- **Frontend**: React + Vite + Tailwind CSS
- **Backend**: Node.js + Express + Socket.io
- **Database**: PostgreSQL in production; SQLite automatically in local development
- **Tests**: Vitest (game rules and full-hand simulations)
- **Deployment**: Railway

## Getting Started

### Prerequisites
- Node.js 18+
- PostgreSQL (production only — leave `DATABASE_URL` unset locally to use SQLite)

### Local Development

1. **Clone and install**
   ```bash
   npm install
   cd client && npm install
   cd ../server && npm install
   ```

2. **Configure the server**
   ```bash
   cp server/.env.example server/.env
   # Edit server/.env with your JWT secrets (and DATABASE_URL for PostgreSQL)
   ```

3. **Set up the database**
   ```bash
   cd server && npm run setup
   # This runs migrations + seeds dad jokes & trivia questions.
   # Safe to re-run: it only adds questions and jokes that are missing.
   ```

4. **Run the app**
   ```bash
   # From project root:
   npm run dev
   # Client: http://localhost:5173
   # Server: http://localhost:3001
   ```

### Running the tests
```bash
cd client && npm test
```

### Railway Deployment

Railway's build and start settings live in the web service's settings (Railway
stopped reading `railway.toml` config files on 2027-01-01). Set them to:

| Setting | Value |
|---|---|
| Builder | Railpack |
| Build command | `cd client && npm ci && npm run build && cd ../server && npm ci --omit=dev` |
| Start command | `cd server && node index.js` |
| Healthcheck path | `/api/health`, timeout 60 s |
| Restart policy | On failure, 3 retries |

The server creates missing tables and seeds trivia and dad jokes itself, so no
pre-deploy step is needed. On startup the server creates any missing tables and seeds trivia and dad jokes
(safe to repeat). You only need to create the services, set variables and add
a domain.

1. **Create the services.** In Railway, create a project (or open an existing
   one) and add:
   - the app: **+ New → GitHub Repo →** this repository (leave *Root Directory* empty)
   - the database: **+ New → Database → PostgreSQL**
2. **Set the app's variables** (app service → **Variables**):

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (a reference to the database service; use its exact name if it isn't "Postgres") |
   | `JWT_SECRET` | a long random string (see below) |
   | `JWT_REFRESH_SECRET` | a *different* long random string |
   | `NODE_ENV` | `production` |
   | `CLIENT_URL` | `https://games.example.com` — the site's final address |
   | `FAMILY_INVITE_CODE` | a word or phrase family members type to sign up (not case-sensitive) |

   Generate each secret on your own computer:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```
3. **Deploy** and check `https://<service>.up.railway.app/api/health` returns
   `{"status":"ok",...}` (Settings → Networking → *Generate Domain* gives a
   temporary address).
4. **Add the custom domain** (Settings → Networking → *Custom Domain*), then
   create the CNAME record Railway shows at your DNS provider. HTTPS is issued
   automatically once DNS resolves.

After that, every push to `main` deploys automatically. If Railway shows the
repo in red or "Could not load branches", its GitHub app can't see this repo:
on GitHub go to Settings → Applications → Railway → Configure and grant access
to this repository.

### Create Admin Account

Register on the live site, then run this in the Postgres service's **Data → Query** tab:
```sql
UPDATE users SET is_admin = TRUE WHERE email = 'your@email.com';
```
Sign out and back in to see the Admin link.

## Project Structure
```
games_suite/
├── client/          # React + Vite + Tailwind
│   └── src/
│       ├── components/   # Shared UI components
│       ├── context/      # Auth & Socket contexts
│       ├── games/        # Individual game implementations
│       │   └── cards/    # Shared trick-taking engine, AI and table UI
│       ├── pages/        # App pages (Landing, Login, Profile, Admin)
│       └── utils/        # API client, card engine, AI opponent
└── server/          # Node.js + Express + Socket.io
    ├── db/          # PostgreSQL pool, migrations, seeds
    ├── middleware/  # JWT auth middleware
    ├── routes/      # API routes
    └── multiplayer/ # Play-together tables (Socket.io)
```

## Play Together (multiplayer)
Family members play at one table from their own devices at the same time.
One person opens a table from **Play Together** and shares its 4-letter code
(or taps **Share invite** to send a link through the phone's share sheet — someone
who isn't signed in is brought back to the table after signing in);
empty seats can be filled with robots (Phoebe, Xavier and Heraldo). Every game
with computer players can be played together: Rook, Spades, Pinochle, Canasta, Bridge and
Hearts (4 players), Hand and Foot (3 each for themselves, or 4 as partners), and 6-Card Golf (1, 3 or 9 holes), Mexican Train (4, 7 or
13 rounds), Tile Rummy (1, 3 or 5 rounds), Tycoon Town (20 or 40 rounds, or until one player is left) and Yacht Rock (2–4 players), and head to head Gin Rummy, Cribbage,
Checkers, Chess and Backgammon (one game, or a match to 3 or 5). Spades tables can play to 200, 300 or
500, and in partnership games the host can move people between seats to choose
partners.

- `server/multiplayer/tables.js` holds the tables in memory (they're for one
  sitting; a restart ends games in progress), checks every move with the same
  rules code the browser uses (each game's `*Engine.js`, e.g.
  `client/src/games/rook/rookEngine.js`; the single-player games run on the same
  engines and table screens), runs
  the robots, and sends each player only their own view of the game.
- A player whose device disconnects keeps their seat; after 30 seconds a robot
  plays for them until they come back.
- Quick reactions (👍 😂 "Nice!" …) are broadcast to the table.
- Tests: `cd server && npm test` plays whole games with simulated players.
