# 數學島 Math Islands

A game-based math app for children aged 5–10, mapped to Taiwan's 108 curriculum. Traditional Chinese and English.

Proposal (Chinese): https://claude.ai/artifact/7NN5ax9NUK6emES3BsCLTs

## Islands

9 islands, 3 levels each. Each level runs in three parts, "I do, we do, you do":

1. 📖 **Watch me**: a worked example, 3–5 narrated steps with pictures.
2. 🤝 **Together**: the child solves one problem step by step (tapping apples, hopping the frog, folding a shape, dealing carrots, answering each sub-question) while the fox leads. Not scored.
3. ✏️ **Practice**: 5 rounds; stars count the ones right on the first try.

Parts 1–2 open on the first visit to a level; 📖 replays them during practice. Stars count rounds answered right on the first try. A wrong answer gets a strategy hint, never a red ✗.

| Island | Opens after | Levels |
|---|---|---|
| 🌳 數數森林 Counting Forest | — | 數一數 count, 青蛙跳數線 number line, 十格框快看 ten-frame flash |
| 🌊 十的海灣 Ten Bay | 數數森林 | 湊十 make ten, 十和幾 11–19, 開船加減 add/subtract to 20 |
| ⛰️ 位值山谷 Place Value Valley | 十的海灣 | 積木合體 base-ten blocks, 數字住哪裡 digit value, 直式加減 carrying/borrowing |
| 🔷 形狀工坊 Shape Workshop (side quest) | 數數森林 | 形狀名字 shapes, 對折看看 symmetry, 量量看 measuring |
| 🌾 乘法農場 Times Farm | 位值山谷 | 排排菜園 arrays, 九九乘法 times tables, 平分紅蘿蔔 sharing |
| 🏪 時間錢幣市集 Time & Money Market (side quest) | 十的海灣 | 看時鐘 clocks, 數錢 coins, 找零錢 change |
| 🍰 分數廚房 Fraction Kitchen | 乘法農場 | 切披薩 fractions, 分數數線 fractions on a line, 一樣多 equivalent fractions |
| ⚓ 大數港口 Big Number Port | 分數廚房 | 大數位值 big place values, 面積與周長 area/perimeter, 小數 decimals |
| 🧩 挑戰島 Challenge Island | 數數森林 | 找規律 patterns, 天平推理 balance, 雞兔同籠 heads and legs |

An island opens once every level on the island it follows has a star. In development (`npm run dev`) every island is open; add `?locked` to try the unlock rule. In a production build, `?all` opens everything.

Every island starts with a real problem its skills solve (the squirrels must count their nuts for winter; the market needs change checked), and every level says where a child uses it in daily life (🎯), on its card and again on the result screen. Children practise harder when they can see why a skill matters.

Wrong choices are the mistakes children typically make (forgetting to carry, reading the end of a ruler that doesn't start at 0, counting tick marks instead of parts, adding instead of multiplying for equal fractions), so a miss tells you something.

## Kids Playground: sign-in, coins and the shared corners

Math Islands is one of the Kids Playground apps (rules R1–R12 in `../CLAUDE.md`).

- **Corners** (`@kidsplayground/ui` v0.1.1, `src/useAccount.ts`): 🏠 Kids Playground at the top left, the 🪙 badge at the
  top right, and "給大人 For grown-ups" at the foot of the map, behind the shared grown-up question, with the
  account, privacy, terms and feedback links and "sign in" or "sign out". The header sits under the corners
  (`kpui-pad-top`). During a level, 🪙 is not a link, and 🏠 or the sign-in hint ask "要離開這一關嗎？" first.
- **Sign-in is optional** (R2). A grown-up signs in with Kids Playground (OAuth client `math-islands`); the server
  (`functions/api/[[path]].ts`, `src/server/session.ts`, copied from My Little Places) keeps a signed cookie with the
  family's children. After sign-in, "誰在玩？ Who is playing?" picks the child (one child is picked without asking).
- **Coins** (R3, `src/coins.ts`): a finished level earns 3 + 1 per star, at most 30 a Taiwan day, only for a signed-in
  child. Task id `math-islands:level:<level id>:<YYYY-MM-DD>` (Taiwan day): a level counts once a day. The server
  checks the id and the cap again (`@kidsplayground/rewards` v0.3.2; the server passes `app: math-islands`, so other apps' new entries earn 0 here). Signed out, the badge shows "登入才能保留金幣".
- **Stars stay on the device, per child** (Q-MI2, `src/store.ts`): a signed-in child's stars are kept under their
  account child id (`math-study:stars:<child id>`); signed out, the device's shared stars (`math-study:v1`) are used.
  The first time a child plays on a device, they start with a copy of the shared stars, so no one loses what they
  earned before. The hand-over from the old address goes into the shared stars. Stars earn no coins; only coins go to
  the shared wallet. When accounts deletes a child (410) or the child leaves the family list, the device drops that
  child's wallet copy and stars.

`npm run check:rewards` (`kp-rewards-check`) fails if the installed rewards is older than `kidsplayground.rewardsMin`
(0.3.2); `build` and `check` run it (rewards README, "Rollout": no build with older rewards may reach the shared database).

## Hosting: from GitHub Pages to Cloudflare Pages

The app needs a server for sign-in and coins, so it moves from GitHub Pages (https://hanktsai-debug.github.io/mathStudy/)
to the Cloudflare Pages project `math-islands` (`wrangler.toml`, base `/`), at the custom domain
**https://math.kidsplayground.tw** (Q-MI1; added to the project in the Cloudflare dashboard). Sign-in works only there:
the accounts client `math-islands` allows one redirect URI, `https://math.kidsplayground.tw/api/auth/signed-in`.

Progress is in `localStorage`, which the new address cannot read. So the old address shows one page, "數學島搬家了
Math Islands has moved" (`moved/index.html`, `moved/main.ts`). It reads the saved progress on the old address and goes
to the new one with it in the URL fragment, `#import=<base64url JSON>` (`src/handover.ts`, about 900 characters at
most). The new site merges it once on start (`takeHandover`, every level keeps the higher star count) and removes the
fragment from the address bar. The fragment never reaches a server.

`.github/workflows/pages.yml` publishes that page once the repository variable `MOVED_TO` is set to
`https://math.kidsplayground.tw/` (also the default of `vite.moved.config.ts`). Until then it does nothing, and GitHub
Pages keeps the app it last published. The page goes on by itself after 5 s; keep it for 12 months, then review.

```sh
npm run deploy           # check:rewards, build, wrangler pages deploy (project math-islands)
npm run pages:dev        # the built app with its server on http://localhost:8797 (local D1)
MOVED_TO=http://localhost:5291/ npx vite --config vite.moved.config.ts --port 5292   # the moved page
```

## Develop

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests: every generator's answers and choices
npm run e2e      # plays all 27 levels in Chrome (uses your installed Chrome), and e2e/connect.spec.ts:
                 # the move across two origins (5291 and 5292), the corners, sign-in and coins (/api mocked)
npm run lint
npm run build
npm run check    # all of the above, plus check:rewards
```

## Layout

- `src/game/logic.ts`, `src/game/quizzes.ts`: pure round generators and scoring (unit-tested)
- `src/levels/`: the lessons (`lessons.tsx`, narration under `teach` in `i18n.ts`), the guided problems (`guides.tsx`, narration under `guide`), the five hand-built levels, the generic `QuizLevel`, its registry (`quizConfig.ts`) and visuals (`visuals.tsx`)
- `src/islands.ts`: islands, levels, unlock rule
- `src/i18n.ts`: all zh-TW and English text, including prompts and hints
- `src/speech.ts`: browser text-to-speech (to be replaced by recorded voice lines)
- `src/store.ts`: progress in `localStorage`; `src/handover.ts`: the move from the old address
- `src/useAccount.ts`, `src/AccountViews.tsx`, `src/accountClient.ts`, `src/coins.ts`: sign-in, coins, the shared corners
- `functions/api/[[path]].ts`, `src/server/`: the Cloudflare Pages server (sign-in, wallet)
- `moved/`: the page the old address shows after the move
- `e2e/`: Playwright play-through
- `prototype/index.html`: the first single-file prototype, kept for reference

To add a level: write a generator in `quizzes.ts`, a visual in `visuals.tsx`, its text and lesson narration in `i18n.ts`, its lesson steps in `lessons.tsx`, its guided problem in `guides.tsx`, then register it in `quizConfig.ts` and `islands.ts`.
