// Copyright (C) 2024–2026 Aiko Hanasaki
// SPDX-License-Identifier: AGPL-3.0-only

export const MIN_SUMMARY_CHILDREN = 1;
const DEFAULT_MIN_CHILDREN = 5;

export const STMB_SUMMARY_TIERS = [
  { tier: 0, key: "memory", label: "Memory" },
  { tier: 1, key: "arc", label: "Arc" },
  { tier: 2, key: "chapter", label: "Chapter" },
  { tier: 3, key: "book", label: "Book" },
  { tier: 4, key: "legend", label: "Legend" },
  { tier: 5, key: "series", label: "Series" },
  { tier: 6, key: "epic", label: "Epic" },
  { tier: 7, key: "odyssey", label: "Odyssey" },
  { tier: 8, key: "saga", label: "Saga" },
  { tier: 9, key: "annal", label: "Annal" },
  { tier: 10, key: "chronicle", label: "Chronicle" },
  { tier: 11, key: "era", label: "Era" },
  { tier: 12, key: "dynasty", label: "Dynasty" },
  { tier: 13, key: "age", label: "Age" },
  { tier: 14, key: "mythos", label: "Mythos" },
  { tier: 15, key: "canon", label: "Canon" },
  { tier: 16, key: "pantheon", label: "Pantheon" },
  { tier: 17, key: "cosmogony", label: "Cosmogony" },
];

export const SUMMARY_TARGETS = STMB_SUMMARY_TIERS.slice(1);
export const MAX_SUMMARY_TIER = SUMMARY_TARGETS.at(-1).tier;
const typeTiers = new Map(SUMMARY_TARGETS.map(({ key, tier }) => [key, tier]));

export function getSummaryTypeTier(type) {
  return typeTiers.get(String(type || "").trim().toLowerCase()) ?? 0;
}

export function requireSummaryTarget(value) {
  const tier = Number(value);
  if (!Number.isInteger(tier) || tier < 1 || tier > MAX_SUMMARY_TIER) {
    throw new RangeError("Invalid consolidation tier");
  }
  return tier;
}

export function pluralizeSummaryLabel(label) {
  const raw = String(label || "").trim();
  if (!raw) return "Entries";
  if (/^series$/i.test(raw)) return raw;
  if (/^mythos$/i.test(raw)) return raw.slice(0, -1) + "i";
  if (/[^aeiou]y$/i.test(raw)) return raw.slice(0, -1) + "ies";
  return raw + "s";
}

const TIER_MAP = new Map(STMB_SUMMARY_TIERS.map((cfg) => [cfg.tier, cfg]));

function normalizeTier(tier) {
  const num = Number(tier);
  return Number.isFinite(num) ? Math.trunc(num) : 0;
}

export function getSummaryTierConfig(tier) {
  const normalizedTier = normalizeTier(tier);
  if (TIER_MAP.has(normalizedTier)) {
    return TIER_MAP.get(normalizedTier);
  }
  return {
    tier: normalizedTier,
    key: `tier${normalizedTier}`,
    label: `Tier ${normalizedTier}`,
  };
}

export function getSummaryTierLabel(tier) {
  return getSummaryTierConfig(tier).label;
}

export function getSummaryTypeKey(tier) {
  return getSummaryTierConfig(tier).key;
}

export function getSourceTierForTarget(targetTier) {
  return Math.max(0, normalizeTier(targetTier) - 1);
}

export function getDefaultSummaryTitleFormat(tier) {
  const cfg = getSummaryTierConfig(tier);
  if (cfg.tier <= 0) return "[000] - {{title}}";
  return `[${String(cfg.key || "tier").toUpperCase()} 000] - {{title}}`;
}

export function getDefaultSummaryMinChildren(tier) {
  return normalizeTier(tier) <= 0 ? 0 : DEFAULT_MIN_CHILDREN;
}

export function normalizeSummaryMinChildren(value, fallback = DEFAULT_MIN_CHILDREN) {
  const parsedValue = Number(value);
  if (Number.isFinite(parsedValue)) {
    return Math.max(MIN_SUMMARY_CHILDREN, Math.trunc(parsedValue));
  }

  const parsedFallback = Number(fallback);
  if (Number.isFinite(parsedFallback)) {
    return Math.max(MIN_SUMMARY_CHILDREN, Math.trunc(parsedFallback));
  }

  return DEFAULT_MIN_CHILDREN;
}

export function isSummaryEntry(entry) {
  return !!entry && entry.stmbSummary === true;
}

export function getEntrySummaryTier(entry) {
  if (!entry || typeof entry !== "object") return 0;
  if (entry.stmbSummary === true) {
    const tier = normalizeTier(entry.stmbSummaryTier);
    return tier > 0 ? tier : 1;
  }
  if (entry.stmbArc === true || String(entry.type || "").toLowerCase() === "arc") {
    return 1;
  }
  return 0;
}

export function isEligibleSummarySourceEntry(entry, sourceTier) {
  if (!entry || typeof entry !== "object") return false;
  if (entry.stmemorybooks !== true) return false;
  if (entry.disable) return false;
  return getEntrySummaryTier(entry) === normalizeTier(sourceTier);
}

export function migrateLorebookSummarySchema(lorebookData) {
  const entries = Object.values(lorebookData?.entries || {});
  let changed = false;
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;

    const isLegacyArc =
      entry.stmbArc === true || String(entry.type || "").toLowerCase() === "arc";
    if (isLegacyArc) {
      if (entry.stmbSummary !== true) {
        entry.stmbSummary = true;
        changed = true;
      }
      if (normalizeTier(entry.stmbSummaryTier) !== 1) {
        entry.stmbSummaryTier = 1;
        changed = true;
      }
      if (entry.type !== "arc") {
        entry.type = "arc";
        changed = true;
      }
    }

    if (entry.disabledByArcId !== undefined && entry.disabledBySummaryId === undefined) {
      entry.disabledBySummaryId = entry.disabledByArcId ?? null;
      changed = true;
    }

    if ("stmbArc" in entry) {
      delete entry.stmbArc;
      changed = true;
    }
    if ("disabledByArcId" in entry) {
      delete entry.disabledByArcId;
      changed = true;
    }
  }
  return changed;
}
