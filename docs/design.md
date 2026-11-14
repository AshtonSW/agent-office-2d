# Design notes

## Look

- **Projection**: 2:1 isometric (tile 64×32 px). +x runs down-right, +y down-left. Back walls on x=0 and
  y=0, front edges cut away like a diorama with a visible floor slab.
- **Everything is a vector path** on Canvas 2D. No images, sprites, tile sets or web fonts. Corners are
  softened by stroking each face in its own color with round joins.
- **Palette** (current proposal, maintainer to confirm):

| Role | Colors |
|---|---|
| Floor | `#f6eee2` / `#f1e6d6` checker |
| Walls | back `#f7e4e1`, left `#fbefe6`, slab `#d9c7e8` |
| Wood | `#f2d6ae` |
| Lounge | sofa `#b9b0e8`, rug `#cfe8e0` |
| States | working `#7ed6a8`, waiting `#ffd84d`, idle `#a0c4ff`, napping `#bdb2ff` |
| Providers | Claude tag `#ff9b7a`, Codex tag `#5fd0b6` |
| Project accents | 10 pastels picked by hashing the project path |

- **Sky** follows local time: dawn 5:30–7, day 7–17, sunset 17–19:30, night otherwise. Night tints the room
  (`source-atop`, so only drawn pixels darken) and adds light back from monitors, the lamp and the doorway.

## Characters

- About **2.2 heads tall** (head ⌀ 22 px, body 16 px, legs 10 px at scale 1; rendered ×1.28).
- Look = hash of the session id (`provider:id`): skin, hair color, 6 hair styles, shirt, pants, accessory
  (glasses, headphones, beanie, flower), small height and animation-phase variation. The id is used instead
  of the display name because names can change mid-session; same session ⇒ same character.
- Four diagonal facings: SE/SW show the face, NE/NW the back (mirrored pairs).
- Poses: stand, walk (4-way, A* on tiles), sit + type, sit + wait (worried mouth, `?` bubble, yellow screen),
  sofa, nap (zZ), wave (leaving), holding a mug at the coffee machine.
- Provider shows as a small lanyard tag on the chest (front views) and in the detail panel.
- Sub-agents: small (×0.6) helpers standing next to the parent's chair.

## Office layout (one floor)

16×12 tiles. Up to 4 pods × 4 desks. A pod belongs to one project (by working directory). Desks face each
other: side A sits facing the viewer (monitor back visible, with a status light), side B sits with its back
to the viewer (screen visible). Lounge with two sofas, lamp, coffee counter, bookshelf, water cooler,
printer, plants, three windows, a doorway with an IN/OUT sign, and a wall status board.

More projects than fit → more floors. Seats are stable: a session keeps its desk while it lives.

## Behaviour

| Session | Character |
|---|---|
| appears (after page load) | enters through the door, walks to its desk |
| working | sits and types; screen scrolls code |
| waiting | returns to desk; `?` bubble; yellow screen/light; listed under "needs you"; floor tab pip |
| idle < 30 min | visits coffee machine, windows, cooler, printer, sofa, or reads at desk |
| idle ≥ 30 min | naps on a free sofa seat (or at the desk) with zZ |
| ends | waves, walks out the door, fades |

Reduced motion: no walking (characters snap into place), no bobbing, typing, blinking, scrolling, clouds or
steam; leaving characters vanish after the wave pose.

## Open choices (for the maintainer)

1. Palette: keep the warm pastel above, or a cooler mint/lavender variant.
2. Character proportion: 2.2 heads (current) vs 2.5 heads (taller body, more room for clothing detail).
3. Whether to show sub-agents always, or only on hover/selection.
