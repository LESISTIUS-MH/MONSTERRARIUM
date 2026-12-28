# Where the brain comes from

## Downloaded (brain/raw/, 540 MB total)
From the official MaleCNS download page <https://male-cns.janelia.org/download/>, bucket `gs://flyem-male-cns/v1.0/connectome-data/flat-connectome/` over plain https. No account, no sign-in, nothing sent.

| file | size | what it is |
|---|---|---|
| `body-annotations-male-cns-v1.0-minconf-0.5.feather` | 13.8 MB | every cell: its type name, left/right, class, tracing status |
| `body-neurotransmitters-male-cns-v1.0.feather` | 41.3 MB | predicted transmitter per cell (gives each connection its + or −) |
| `connectome-weights-male-cns-v1.0-minconf-0.5-traced-only.feather` | 484.5 MB | every connection between finished cells, with its number of synapses |

**Licence:** CC-BY 4.0 (stated on the download page). Credit required, use otherwise free.

**Cite:** Janelia FlyEM, *MaleCNS connectome v1.0* (male *Drosophila melanogaster* central nervous system), <https://male-cns.janelia.org>; Nern et al., "Sexual dimorphism in the complete connectome of the Drosophila male central nervous system".

A known gap: the connection file is sorted strongest first, and the copy that arrives ends partway down the weak tail, so everything from 5 synapses upward is present and below that is not. The cut-off actually used is stored as `minsyn` in `circuit.json` and printed by the tests.

## Made here
- `build.py` — cuts the small circuit out and writes `circuit.npz`, `circuit.json` and `flybrain_data.js` (123–290 KB).
- `flybrain.js` — runs it in the browser. `flybrain_data.js` must be loaded first.
- `test.js` — the behaviour tests, each one also run with the wiring shuffled as a control.
- `probe.js` — shows what each single sense reaches.

## Real wiring versus our own additions
**Real (straight from the files):** which cells exist and what they are called, who connects to whom, how many synapses, left or right, and whether a cell excites or inhibits (from its predicted transmitter).

**Ours (no wiring map contains these):** how a cell turns input into firing (one time constant, one gain, one threshold for all); energy, water and tiredness levels; the restless drive that makes a quiet animal wander; turning cell activity into walking, turning and so on; and the predator changes.

**Honest gaps**
- Which labellar taste cells are sugar and which are water is not annotated in this release, so they are used as one taste channel; whether a mouthful counts as food or water is decided by what the animal is touching, not by the brain.
- Both antennae feed the same smell relay cells here, so this piece carries *how strong* a smell is but not *which side*. The brain decides whether to follow a smell; the direction comes from the two sides of the nose in the readout.
- Sleep: the sleep-pressure cells (ER5) and the sleep-promoting cells (FB6/ExR) are real and present, but the pressure that builds them up is our tiredness level.
- Optic lobe, ventral nerve cord and motor cells below the neck are left out: too big, and the animal's legs are animation, not muscles.
