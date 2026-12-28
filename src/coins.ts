// Coins for a finished level (rule R3, the coins table in ../CLAUDE.md): 3, plus 1 per star, at most 30 a
// Taiwan day. Only a signed-in child earns; signed out, the app shows "sign in to keep your coins".
//
// Task id: `math-islands:level:<level id>:<Taiwan day>`. A level counts once a day, so a child can't fill
// the day's cap by replaying the easiest level, and a level played again on another day counts again. The
// server checks the id and the cap again (rewards `admitEarnings`).

import { earn, taipeiDay, type Earned, type Wallet } from '@kidsplayground/rewards'

export const APP_ID = 'math-islands'

/** The coins a level gives for its stars (1 to 3). */
export const levelCoins = (stars: number): number => 3 + Math.max(0, Math.min(3, Math.floor(stars)))

export const levelTask = (levelId: string, now: number): string => `${APP_ID}:level:${levelId}:${taipeiDay(now)}`

/** Adds a finished level's coins to the wallet, within the daily cap; says whether they counted. */
export function earnLevel(w: Pick<Wallet, 'ledger'>, levelId: string, stars: number, now = Date.now()): Earned {
  return earn(w, { app: APP_ID, task: levelTask(levelId, now), coins: levelCoins(stars) }, now)
}
