# 05 — Probability-Aware Threat Prediction (`P03.5`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Phase:** Phase 03 — Computer AI 2.0
- **Work Package:** `P03.5`
- **Source Files:**
  - `src/app/core/ai/engine/probability-analyzer.ts`
  - `src/app/core/ai/engine/threat-analyzer.ts`
  - `src/app/core/ai/engine/probability-analyzer.spec.ts`
  - `src/app/core/ai/engine/threat-analyzer.spec.ts`

---

## 1. Disclosed Dice Probability Model (`ProbabilityAnalyzer`)

`ProbabilityAnalyzer` reads the active `DiceConfiguration` without ever querying or perturbing the live RNG:
- **Classic Mode (`!diceConfig.advantage || diceConfig.name === 'fair'`):**
  $$P_c(d) = \frac{1}{6} \quad \forall d \in \{1, 2, 3, 4, 5, 6\}, \;\forall c \in \{\text{red}, \text{green}, \text{yellow}, \text{blue}\}$$
- **Disclosed Asymmetric Advantage Modes (`mild`, `strong`, `custom`):**
  $$P_c(d) = \begin{cases} \text{normalize}(\text{blueGreen})[d] & \text{if } c \in \{\text{blue}, \text{green}\} \\ \text{normalize}(\text{redYellow})[d] & \text{if } c \in \{\text{red}, \text{yellow}\} \end{cases}$$

---

## 2. Single-Roll & Multi-Opponent Threat Formulation (`ThreatAnalyzer`)

### 2.1 Zero-Risk Protected Zones
Any token in the yard (`position === -1`), inside its colored home lane (`52 <= position <= 56`), finished at home (`position === 57`), or standing on any of the 8 `SAFE_SQUARES` (`isProtectedSafeSquare(color, position) === true`) has exact capture risk `0` and classification `'SAFE'`.

### 2.2 Deduplicated Union of Capturing Faces Per Opponent
For an unprotected common-path square `[targetRow, targetCol]` (`0 <= position <= 51`), for each active opponent $o \neq p$:
1. Identify the set of **unique dice faces** $F_o \subseteq \{1, 2, 3, 4, 5, 6\}$ such that opponent $o$ has at least one token at $0 \le \text{oppPos} < 52$ where $\text{oppPos} + d < 52$ and $\text{getCanonicalCoordinate}(o.\text{color}, \text{oppPos} + d) = [\text{targetRow}, \text{targetCol}]$.
2. Compute opponent $o$'s single-roll capture availability using a bitmask over $F_o$:
   $$P_{\text{direct}}(o) = \sum_{d \in F_o} P_{o.\text{color}}(d)$$
   Multiple tokens of opponent $o$ threatening `[targetRow, targetCol]` on the same face $d$ never double-count $P_{o.\text{color}}(d)$.

### 2.3 Two-Step Bonus-Roll Reach (`6` + Follow-Up Face $d_2$)
When `maxConsecutiveSixes === 0 || maxConsecutiveSixes >= 2`, if opponent $o$ has a token at distance $7..12$ behind `[targetRow, targetCol]` ($\text{oppPos} + 6 < 52$), rolling a `6` grants a bonus roll $d_2 \in F_{o,\text{bonus}}$ that can capture on the same turn:
$$P_{\text{bonus}}(o) = P_{o.\text{color}}(6) \cdot \sum_{d_2 \in F_{o,\text{bonus}}} P_{o.\text{color}}(d_2)$$

### 2.4 Multi-Opponent Aggregation & Turn-Order Weighting
Across all active opponents $o_1, \dots, o_k$ in clockwise turn order ($\text{turnDistance} \in \{1, 2, 3\}$):
- **Direct Availability Probability:**
  $$P_{\text{avail}} = 1 - \prod_{j=1}^k \left(1 - P_{\text{direct}}(o_j)\right)$$
- **Turn-Order & Selection-Weighted Capture Exposure:**
  $$P_{\text{eff}}(o_j) = \min\left(1, P_{\text{direct}}(o_j) + (1 - P_{\text{direct}}(o_j)) \cdot 0.75 \, P_{\text{bonus}}(o_j)\right) \cdot w_{\text{turn}}(\text{offset}_j) \cdot w_{\text{select}}(o_j)$$
  $$P_{\text{weighted}} = 1 - \prod_{j=1}^k \left(1 - P_{\text{eff}}(o_j)\right)$$
  where $w_{\text{turn}}(1) = 1.00$, $w_{\text{turn}}(2) = 0.92$, $w_{\text{turn}}(3) = 0.85$, and $w_{\text{select}}(o_j) \in \{0.94, 1.00\}$.

---

## 3. Threat Classification & Mandatory Test Matrix

| Classification Label | Probability Condition | Verified Example |
|---|---|---|
| `SAFE` | $P_{\text{avail}} = 0$ and $P_{\text{compound}} = 0$ | Protected star/start squares, home lane `52..56`, or no opponent within reach |
| `LOW_RISK` | $0 < P_{\text{effective}} \le 0.17$ | Single capturing face in Classic mode ($1/6 \approx 0.1667$) or Red/Yellow `6`-chase in Strong Advantage ($0.08$) |
| `MODERATE_RISK` | $0.17 < P_{\text{effective}} \le 0.34$ | Two capturing faces in Classic mode ($2/6 \approx 0.3333$) or two independent 1-face opponents ($11/36 \approx 0.3056$) |
| `HIGH_RISK` | $P_{\text{effective}} > 0.34$ | Three+ capturing faces in Classic mode ($\ge 0.50$) or Blue/Green `6`-chase in Strong/Custom Advantage ($0.35–0.60$) |

All **9 mandatory threat scenarios** in `P03.5` are verified in `src/app/core/ai/engine/threat-analyzer.spec.ts` (`6/6` spec blocks passing).
