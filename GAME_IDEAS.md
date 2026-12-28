# MONSTERRARIUM: game ideas for LATER

Written down from the user's message of 25 December 2026. Nothing here is built yet and nothing here may be started before the user says so.
First the eight tanks are finished. Parts marked "open" are not decided by the user.

## Food
- All small monsters of the food list (`catalogue/ALL/food1.jpg` to `food3.jpg`, F1 to F60, data in `food.json`; without cats and little people and the Aptonoth with cargo) stay in as food the player can choose from.
- The player selects food per category: insects, crustaceans, reptiles, mammals (user, 26 Dec 2026; `categories.py`).
- Bnahabra and Konchu are one choice each; the tank type sets the colour (user, 26 Dec 2026). Bnahabra: warm red, cold blue, medium green, beach yellow. Konchu: warm red, cold white, medium green, beach brown. Warm = desert, volcano; cold = tundra; medium = paludarium, jungle, peaks, jurassic, field; beach = island. The four types are the user's, which colour and tank goes where is Claude's proposal.
- One version per animal, in this order: MH Online, MHXX, MH4U, Frontier, MH3U.
- Each food gets its own protein level, vitamin level and so on, which make the player's monster stronger.
- Unlocks: the longer the monster lives, the more battles it wins and the higher its level, the more food (more protein) opens up.

## Battles
- Two modes: story battle and online battle, each with its own separate system.
- Both have a death mode and a faint mode.
- Both kinds of story monster (death mode and faint mode) can also be fought online.
- Death mode battles give 5 times the exp.

## Monster versions
- Newest rule (user, 26 Dec 2026): same model with another texture and behaviour = a variant chosen at the start; only a really different model is an evolve. Proposal and measured models: `GROWTH_PLAN.md` (not approved).
- The player picks a version of the monster, for example green or normal Plesioth.
- Two kinds:
  - look-alikes: same model, other texture and behaviour (example: Green Plesioth);
  - stronger ones: other model and behaviour (example: Zenith Plesioth).
- With leveling a monster becomes a different model. The user's example: Zenith Plesioth at level 20 ("just an example").
- Picture list: `catalogue/ALL/variants1.jpg` and further, numbers V1 and up, data in `variants.json`. The user chooses which ones go in.

## Live Wallpaper Mode
- Dedicated desktop **Live Wallpaper** version / toggle where the vivarium runs continuously in the background without requiring maintenance:
  - The Main Monster **cannot die** (immortal / starvation death disabled).
  - Food creatures **automatically respawn on their own** after a while so the ecosystem stays alive and active hands-free.

## Open
- Which versions go in, and at which levels.
- What faint mode costs the monster.
- Whether story and online keep separate levels and exp.
- How online play works (server, accounts, cheating).
- "No beams or elemental attacks" is a settled rule for the tanks. Whether it also holds in battles is not decided.
- The game uses Capcom's models and textures, which matters once other people play it online.
