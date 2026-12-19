# CodePulse Scoring & Tier Reference

This document describes the Pulse Score formula, persona classification, global rank percentiles, and badge tier thresholds implemented in `src/app/api/github/developer/route.ts`, `src/app/api/badge/[username]/route.ts`, and `src/lib/scoring/pulse-score.ts`.

## 1. Pulse Score Formula

Given non-negative developer metrics (`totalCommits`, `totalPRs`, `totalStars`, `followers`):

```text
rawScore = totalCommits * 0.01 + totalPRs * 0.5 + totalStars * 1.0 + followers * 0.5
pulseScore = min(100, round(rawScore))
```

| Input | Weight | Notes |
| --- | --- | --- |
| `totalCommits` | `0.01` | 100 commits = 1 point |
| `totalPRs` | `0.50` | 2 pull requests = 1 point |
| `totalStars` | `1.00` | 1 repository star = 1 point |
| `followers` | `0.50` | 2 followers = 1 point |
| Cap | `100` | Clamped to `[0, 100]` |

## 2. Persona Rules

| Condition | Persona |
| --- | --- |
| `pulseScore > 80` | Open Source Hero |
| `50 < pulseScore <= 80` | Consistent Coder |
| `pulseScore <= 50` | Weekend Warrior |

## 3. Global Rank & Percentile Thresholds

| Condition | Global Rank | Percentile |
| --- | --- | --- |
| `pulseScore > 90` | Top 0.1% Worldwide | `0.1` |
| `75 < pulseScore <= 90` | Top 1% Worldwide | `1` |
| `60 < pulseScore <= 75` | Top 5% Worldwide | `5` |
| `40 < pulseScore <= 60` | Top 15% Worldwide | `15` |
| `25 < pulseScore <= 40` | Top 30% Worldwide | `30` |
| `pulseScore <= 25` | Top 50% Worldwide | `50` |

## 4. Badge Tier Thresholds

| Score Range | Tier |
| --- | --- |
| `score >= 90` | `LEGENDARY` |
| `75 <= score < 90` | `DIAMOND` |
| `50 <= score < 75` | `GOLD` |
| `25 <= score < 50` | `SILVER` |
| `score < 25` | `BRONZE` |

## 5. Worked Examples

### Example A: Early-Career Contributor
- Inputs: `totalCommits = 400`, `totalPRs = 12`, `totalStars = 8`, `followers = 10`
- Calculation: `round(400 * 0.01 + 12 * 0.5 + 8 * 1 + 10 * 0.5) = round(4 + 6 + 8 + 5) = 23`
- Result: `pulseScore = 23`, Persona = `Weekend Warrior`, Global Rank = `Top 50% Worldwide` (`50%`), Tier = `BRONZE`

### Example B: Active Maintainer
- Inputs: `totalCommits = 1500`, `totalPRs = 40`, `totalStars = 35`, `followers = 24`
- Calculation: `round(1500 * 0.01 + 40 * 0.5 + 35 * 1 + 24 * 0.5) = round(15 + 20 + 35 + 12) = 82`
- Result: `pulseScore = 82`, Persona = `Open Source Hero`, Global Rank = `Top 1% Worldwide` (`1%`), Tier = `DIAMOND`
