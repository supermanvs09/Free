# Intro L — study first, then concept

## 1. What the rebrand.gallery tech intros actually do

Read from the frame sheets of each reel (not from memory).

| Brand | What the company does | What the motion shows | Style |
|---|---|---|---|
| Bytebase | governs database changes and access | its own workflow states: "IN PROGRESS", "Manual review → APPROVED", Human / Agent → access request, inside its five brand tiles | flat geometric tiles, bright colour blocks, light ground |
| Cloudflare | network that runs a share of the internet | "Everything / powering 15% of the Internet", a compute diagram, a traffic spike chart ("Let it spike") | orange grain plus blueprint line drawings |
| Docker | trusted runtime, now for AI agents | agents raise real-looking warnings (".env uploaded", "DROP DATABASE prod"), then the whale carries the containers safely | soft illustrated landscape, one gradient light |
| Magnific | AI creative suite | a sentence word by word ("we are / so you / level up / with pro workflows") over a collage of real outputs; its tool list scrolls | black plus photo collage, kinetic words |
| Superhuman | fast email | its own text-selection cursor edits the word "new" | cream ground, interaction as motion |
| Remote | global payroll | real product screens, then folded 3D shapes taken from the logo | loud colour fields |
| Warp | "the fastest way to run a company" | speed footage, a typing caret through the type specimen | yellow, black, film |
| OpenAI | research lab | construction grid, dot geometry, the type system | white editorial |

**The pattern (all eight):**
1. One sentence of what the company does, in its own voice.
2. Shown with the company's own material: its real UI states, feature names, numbers, or its own interaction.
3. Inside one visual system built from its logo.
4. Lockup last, small.

None of them invents a metaphor for the viewer to decode. I2, J and K all did: a sentence about the logo, particles that become the D, a "fake" that shatters. J and K also break the motion skill's own never-ship list ("a dot that becomes the logo", "a transformation chain"). I2, J and K were also dark, which the user had already rejected for this intro.

## 2. Deep Algorithms inventory (from `src/data/products.js`)

- **Logo:** the D, a bowl plus one slash.
- **What it does, in its own words:**
  - Zenstra: "checks every action against its task before it runs".
  - adapID: "scores every human and machine identity continuously".
  - Fraud: "a reason for every decision".
  - ICMS: "masks it where it should not be seen", "audit-ready evidence".
- **Real numbers:**
  - < 80 ms risk decision at every event
  - < 5 min audit package
  - 90 days of CloudTrail
- **Ground:** light (user preference).

## 3. Three ideas, different kinds

**L1 "Before it runs": UI documentary of one decision, three times (Bytebase kind). Recommended.**

The D's slash is a check line on a light ground. Three real actions arrive at it, one per product. Each is answered by its product, and each answer is a state change (the Bytebase grammar):

1. **AI agent:** `DELETE /prod/customers`. Zenstra answers "Blocked: outside its task".
2. **Bank login, then a ₹48,000 transfer:** adapID answers "Risk 0.92 · step-up · 74 ms".
3. **A KYC record with an Aadhaar number:** ICMS answers "XXXX XXXX 4821", masked as it crosses.

Then:
- The three answered cards slide down the slash and stack into the bowl's three bands, making the D.
- The wordmark appears, and the lockup flies to the header.
- Length is about 6 s. No slogan.

**Why it fits:** it is the only one of the three that says what the company does, with its own products, in about 5 seconds.

**Risk:**
- The cards could echo the hero card. Mitigation: the intro shows only the decision moment (a single line plus its answer chip), never a dashboard.
- The data is illustrative. The values follow the product copy but are not captures.

**L2 "One sentence" (Magnific kind).**

"We check every human, machine and AI agent before it acts" plays word by word. Behind each noun, one real object flashes: a login, an IAM key, an agent's tool call. On "before it acts", the slash cuts the sentence and the D closes.

**Risk:** it is text-led. The user called earlier sentence-intros "already in the hero".

**L3 "Drawn from the work" (OpenAI construction kind).**

A blueprint grid on white. The D is constructed from three measured lines, each labelled with a real figure (< 80 ms, < 5 min, 90 days).

**Risk:** it is about the logo, not the job. It fails the "what do they do" test the user set.

**Pick: L1.**

**Cover-the-logo test:** an agent's prod delete, a ₹ transfer and an Aadhaar mask, answered in one line. That combination is Deep Algorithms' product line and nobody else's.
