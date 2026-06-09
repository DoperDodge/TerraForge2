# TerraForge 2

A free, original 2D sandbox adventure for the browser — the sequel to TerraForge.
Mine, build, craft, fight bosses and explore procedurally generated worlds with
friends. Everything (code, pixel art, music) is generated and original.

## Features

- **Accounts** — sign in / create an account; your characters, worlds and mods
  are all saved server-side to your account.
- **3 world sizes** — Small (1200×400), Medium (2200×650), Large (3500×1000),
  generated from a seed with biomes: forest, desert, snow, jungle, the Blight,
  oceans, sky islands, the Catacombs, a jungle Hive and the Underworld.
- **Multiplayer hosting built in** — every world runs on the server. Share a
  6-character invite code, or make a world public. Works on Railway out of the box.
- **Terraria-style menu flow** — title screen → character select/create
  (hair, skin, clothes, eyes) → world select/create → play.
- **Mining & building** — pickaxes, axes, hammers, walls, platforms, doors,
  chests, beds (set spawn), torches, crafting stations, buckets, liquids
  (water + lava → obsidian), falling sand, growing trees and spreading grass.
- **Combat** — melee, bows + guns with ammo, magic with mana, a summonable
  minion, throwables, crit/knockback/defense, buff tonics and food.
- **150+ items** — 7 ore/armor tiers (Copper → Starforged), unique weapons,
  accessories (double jump, wings, grappling hooks, lamps…), potions, vanity
  of coins, and more.
- **17+ enemy types** across biomes/depths/day-night, with events like
  **Crimson Nights** and falling stars.
- **6 bosses** — King Gloop, The Watcher, Maw of the Deep (worm), Bonelord,
  Hive Queen and Infernus, Tyrant of the Core — each with their own AI,
  summon items, drops and a boss health bar.
- **4 town NPCs** — Sage, Trader, Medic, Tinker — that arrive as you progress,
  with shops, healing and dialogue.
- **Built-in mod support** — declarative JSON mods that add items, blocks,
  recipes and enemies (with custom pixel-art sprites). Worlds remember their
  mods; joining players are offered the exact same set automatically and the
  server enforces a mod-hash match.
- **Day/night cycle**, dynamic lighting, parallax backgrounds, particles,
  procedural chiptune music + SFX, minimap and full-screen map (M).

## Running locally

```bash
node server/index.js          # then open http://localhost:3000
```

No npm install needed — the server has zero dependencies (Node 18+).

## Deploying on Railway

1. Create a new Railway project from this repo (Nixpacks auto-detects Node).
2. That's it — `railway.toml` sets the start command and `/health` healthcheck.
3. **Recommended:** add a Railway **Volume** mounted at `/data` and set the
   environment variable `DATA_DIR=/data` so accounts and worlds survive
   redeploys.

| Env var    | Default  | Meaning                          |
| ---------- | -------- | -------------------------------- |
| `PORT`     | `3000`   | HTTP port (Railway sets this)    |
| `DATA_DIR` | `./data` | Where accounts/worlds are stored |

World memory: Small ≈ 2 MB, Medium ≈ 5 MB, Large ≈ 11 MB per *running* world
(idle worlds are saved and unloaded after 30s with nobody online), so all
three sizes are comfortable on Railway's starter plans.

## Controls

| Key            | Action                                |
| -------------- | ------------------------------------- |
| A/D or ←/→     | Move                                  |
| Space/W        | Jump (hold for wings / feather fall)  |
| S              | Drop through platforms                |
| Mouse L        | Use held item (mine/place/attack)     |
| Mouse R        | Interact (doors, chests, beds, NPCs)  |
| 1-0 / wheel    | Select hotbar slot                    |
| I / Tab        | Inventory + crafting                  |
| E              | Grappling hook (equip one first)      |
| H              | Quick-drink a healing vial            |
| Q              | Drop one of the held item             |
| M              | Full-screen map                       |
| Enter          | Chat                                  |
| Esc            | Close panels / pause menu             |

## Progression guide (spoilers!)

Chop wood → workbench → copper tools → mine iron/silver/gold → craft the
**Gel Sigil** (gel + gold bars) to fight **King Gloop** → gather Gazer lenses
at night for the **Watchful Idol** → mine **Gloomite** in the Blight (its
chasms hide Gloom Altars for crafting) → **Wriggling Bait** summons the Maw
deep underground → raid the **Catacombs** for the Cursed Skull → the jungle
Hive holds the **Amber Heart** → forge an **Ember Effigy** from underworld
Ember ore and face **Infernus** → smelt **Starforged bars** from his core for
the best gear in the game.

## Modding

Mods are single JSON files. Add them in **Mods** from the main menu (paste or
load the example), then tick them when creating a world. Anyone joining that
world gets offered the same mods automatically — the server refuses clients
whose mod set doesn't match the world's (hash-checked).

```jsonc
{
  "name": "MyMod", "version": "1.0",
  "items":   [{ "key": "zap_rod", "name": "Zap Rod", "type": "magic",
                "dmg": 15, "mana": 6, "projectile": "spark",
                "sprite": ["..a", ".c.", "c.."], "palette": {"a": "#ffe45e", "c": "#8a6a4a"} }],
  "tiles":   [{ "key": "zap_block", "name": "Zap Block", "hardness": 30,
                "light": 6, "color": "#ffe45e" }],
  "recipes": [{ "out": "zap_rod", "n": 1, "station": "anvil",
                "in": [["gold_bar", 5], ["fallen_star", 2]] }],
  "enemies": [{ "key": "zapper", "name": "Zapper", "ai": "flyer", "hp": 30,
                "dmg": 12, "spawn": {"biomes": ["any"], "layer": "surface",
                "time": "night", "weight": 5},
                "sprite": ["aa", "aa"], "palette": {"a": "#ffe45e"} }]
}
```

- Item `type`: `material | block | melee | ranged | magic | accessory | potion | food | thrown`
- Enemy `ai` presets: `walker | hopper | flyer | bat | crawler | caster | wisp`
- `sprite` is rows of palette characters (`.` = transparent).
- See `client/example-mod.json` for a complete working example (CrystalCaves).

## Architecture

```
server/index.js    HTTP + REST API + zero-dependency WebSocket server
server/store.js    accounts (scrypt), sessions, characters, worlds, mods on disk
server/worldgen.js seeded terrain/biomes/structures/loot generation
server/game.js     authoritative world sim: enemies, 6 boss AIs, liquids,
                   spawning, NPCs, drops, growth, autosave
shared/defs.js     tiles, walls, 150+ items, 100+ recipes, buffs
shared/mobs.js     enemies, bosses, town NPCs
client/            canvas engine: physics, combat, lighting, pixel-art
                   generation, chiptune audio, menus, inventory/crafting UI
```

## Roadmap ideas

Wiring/mechanisms, fishing, rain & sandstorms, more events (goblin-style
invasions), pets, dyes/vanity slots, leaderboards, spectator mode.
