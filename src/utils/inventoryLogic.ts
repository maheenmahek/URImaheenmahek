import type {
  AiInsightItem,
  AiInsightsReport,
  Ambulance,
  AmbulanceReadinessScore,
  ExpiryStatus,
  InventoryItem,
  ReadinessConfig,
  ReadinessStatus,
  StockStatus,
  SystemState,
  VerificationRecord,
} from '../types/rescuesync.ts';

export interface ExpiryEvaluation {
  daysUntilExpiry: number;
  status: ExpiryStatus;
  severity: 'critical' | 'high' | 'warning' | 'upcoming' | 'normal';
  isExpired: boolean;
  usable: boolean;
}

function startOfDayUtc(dateInput: Date | string): number {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export function calculateExpiryInfo(expiryDate: string, now: Date = new Date()): ExpiryEvaluation {
  const todayMs = startOfDayUtc(now);
  const expMs = startOfDayUtc(expiryDate);
  const daysUntilExpiry = Math.floor((expMs - todayMs) / (1000 * 60 * 60 * 24));

  if (daysUntilExpiry < 0) {
    return {
      daysUntilExpiry,
      status: 'Expired',
      severity: 'critical',
      isExpired: true,
      usable: false,
    };
  }
  if (daysUntilExpiry <= 7) {
    return {
      daysUntilExpiry,
      status: 'Expiring in 7 Days',
      severity: 'high',
      isExpired: false,
      usable: true,
    };
  }
  if (daysUntilExpiry <= 30) {
    return {
      daysUntilExpiry,
      status: 'Expiring in 30 Days',
      severity: 'warning',
      isExpired: false,
      usable: true,
    };
  }
  if (daysUntilExpiry <= 90) {
    return {
      daysUntilExpiry,
      status: 'Expiring in 90 Days',
      severity: 'upcoming',
      isExpired: false,
      usable: true,
    };
  }
  return {
    daysUntilExpiry,
    status: 'Valid',
    severity: 'normal',
    isExpired: false,
    usable: true,
  };
}

export function calculateUsableQuantity(item: InventoryItem, now: Date = new Date()): number {
  const exp = calculateExpiryInfo(item.expiryDate, now);
  if (exp.isExpired) return 0;
  return Math.max(0, item.quantity);
}

export function calculateStockStatus(item: InventoryItem, now: Date = new Date()): StockStatus {
  const exp = calculateExpiryInfo(item.expiryDate, now);
  if (exp.isExpired) return 'Expired';
  if (item.quantity <= 0) return 'Out of Stock';
  if (item.quantity < item.minStockLevel) return 'Low Stock';
  return 'Optimal';
}

export function calculateAmbulanceReadiness(
  ambulance: Ambulance,
  allInventory: InventoryItem[],
  allVerifications: VerificationRecord[],
  config: ReadinessConfig,
  now: Date = new Date()
): AmbulanceReadinessScore {
  const items = allInventory.filter((i) => i.ambulanceId === ambulance.id);
  const verifications = allVerifications
    .filter((v) => v.ambulanceId === ambulance.id)
    .sort((a, b) => new Date(b.verifiedAt).getTime() - new Date(a.verifiedAt).getTime());

  let adequateItems = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let expiredCount = 0;
  let expiringSoonCount = 0;
  let criticalShortages = 0;

  for (const item of items) {
    const exp = calculateExpiryInfo(item.expiryDate, now);
    if (exp.isExpired) {
      expiredCount++;
    } else if (exp.daysUntilExpiry <= 30) {
      expiringSoonCount++;
    }

    const usable = calculateUsableQuantity(item, now);
    if (usable <= 0) {
      if (!exp.isExpired) outOfStockCount++;
      criticalShortages++;
    } else if (usable < item.minStockLevel) {
      lowStockCount++;
      if (usable <= Math.floor(item.minStockLevel * 0.5)) {
        criticalShortages++;
      }
    } else {
      adequateItems++;
    }
  }

  const totalItems = items.length;
  const availabilityRatio = totalItems > 0 ? adequateItems / totalItems : 0;
  const availabilityPoints = Math.round(availabilityRatio * config.availabilityWeight);

  const latestVerification = verifications[0] ?? null;
  const latestVerificationAt = latestVerification ? latestVerification.verifiedAt : null;
  const hoursSinceVerification = latestVerification
    ? (now.getTime() - new Date(latestVerification.verifiedAt).getTime()) / (1000 * 60 * 60)
    : Infinity;

  const recentVerificationComplete = hoursSinceVerification <= 48;
  const verificationPoints = recentVerificationComplete
    ? config.verificationWeight
    : hoursSinceVerification <= 120
      ? Math.round(config.verificationWeight * 0.5)
      : 0;

  const remainingBase = Math.max(0, 100 - config.availabilityWeight - config.verificationWeight);
  const shortageDeduction = criticalShortages * config.shortagePenalty;
  const expiredDeduction = expiredCount * config.expiredPenalty;
  const unresolvedDiscrepancies = verifications.filter(
    (v) => v.discrepancyFlagged && !v.discrepancyResolved
  ).length;
  const discrepancyDeduction = unresolvedDiscrepancies * config.discrepancyPenalty;

  const rawScore =
    availabilityPoints +
    verificationPoints +
    remainingBase -
    shortageDeduction -
    expiredDeduction -
    discrepancyDeduction;

  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  let status: ReadinessStatus = 'Ready';
  if (
    score < config.attentionThreshold ||
    unresolvedDiscrepancies > 0 ||
    expiredCount > 1 ||
    outOfStockCount > 0 ||
    ambulance.operationalStatus === 'Maintenance'
  ) {
    status = score < config.attentionThreshold || ambulance.operationalStatus === 'Maintenance' ? 'Not Ready' : 'Needs Attention';
  } else if (score < config.readyThreshold || expiredCount > 0 || lowStockCount > 0) {
    status = 'Needs Attention';
  }

  return {
    ambulanceId: ambulance.id,
    score,
    status,
    totalItems,
    adequateItems,
    lowStockCount,
    outOfStockCount,
    expiredCount,
    expiringSoonCount,
    unresolvedDiscrepancies,
    recentVerificationComplete,
    latestVerificationAt,
    breakdown: {
      availabilityPoints,
      verificationPoints,
      shortageDeduction,
      expiredDeduction,
      discrepancyDeduction,
    },
  };
}

export function generateRuleBasedInsights(
  state: SystemState,
  now: Date = new Date()
): AiInsightsReport {
  const insights: AiInsightItem[] = [];

  // 1. Expired and near-expiry risks
  const expiredItems = state.inventory.filter((i) => calculateExpiryInfo(i.expiryDate, now).isExpired);
  const urgentExpiring = state.inventory.filter((i) => {
    const e = calculateExpiryInfo(i.expiryDate, now);
    return !e.isExpired && e.daysUntilExpiry <= 30;
  });

  if (expiredItems.length > 0 || urgentExpiring.length > 0) {
    const affected = Array.from(
      new Set([...expiredItems, ...urgentExpiring].map((i) => i.ambulanceId))
    );
    insights.push({
      id: 'INS-EXPIRY',
      category: 'Expiry Risk',
      severity: expiredItems.length > 0 ? 'critical' : 'warning',
      title: `${expiredItems.length} expired batch(es) and ${urgentExpiring.length} batch(es) expiring within 30 days`,
      finding: `Expired batches (${expiredItems.map((i) => `${i.name} [${i.batchNumber}]`).join(', ') || 'None'}) must be quarantined and removed from usable stock immediately. ${urgentExpiring.length} additional batches expire within 30 days.`,
      recommendation:
        'Schedule immediate pharmacy exchange for expired stock on affected vehicles and prioritize FEFO (First-Expired, First-Out) rotation during pre-departure restocking.',
      affectedUnits: affected,
    });
  }

  // 2. Frequently depleted / low-stock supplies across fleet
  const lowOrOut = state.inventory.filter((i) => {
    const s = calculateStockStatus(i, now);
    return s === 'Low Stock' || s === 'Out of Stock';
  });
  const nameCounts: Record<string, { count: number; units: Set<string> }> = {};
  for (const item of lowOrOut) {
    if (!nameCounts[item.name]) {
      nameCounts[item.name] = { count: 0, units: new Set() };
    }
    nameCounts[item.name].count += 1;
    nameCounts[item.name].units.add(item.ambulanceId);
  }
  const repeatedSupplies = Object.entries(nameCounts).sort((a, b) => b[1].count - a[1].count);

  if (lowOrOut.length > 0) {
    const topItem = repeatedSupplies[0];
    insights.push({
      id: 'INS-DEPLETION',
      category: topItem && topItem[1].count > 1 ? 'Recurring Shortages' : 'Depleted Supplies',
      severity: lowOrOut.some((i) => i.quantity === 0) ? 'critical' : 'warning',
      title: `${lowOrOut.length} stock threshold breach(es) detected across fleet`,
      finding: topItem
        ? `"${topItem[0]}" shows repeated threshold deficits across ${topItem[1].count} unit(s). Overall, ${lowOrOut.filter((i) => i.quantity === 0).length} item(s) are completely depleted.`
        : `${lowOrOut.length} supplies are currently below configured minimum thresholds.`,
      recommendation:
        'Increase baseline par levels by 20–25% for high-turnover consumables and approve pending replenishment orders for zero-stock items first.',
      affectedUnits: Array.from(new Set(lowOrOut.map((i) => i.ambulanceId))),
    });
  }

  // 3. Ambulances with recurring inventory / discrepancy problems
  const unitScores = state.ambulances.map((amb) =>
    calculateAmbulanceReadiness(amb, state.inventory, state.verifications, state.readinessConfig, now)
  );
  const problemUnits = unitScores
    .filter((u) => u.status !== 'Ready')
    .sort((a, b) => a.score - b.score);

  if (problemUnits.length > 0) {
    insights.push({
      id: 'INS-FLEET',
      category: 'Fleet Problem Unit',
      severity: problemUnits.some((u) => u.status === 'Not Ready') ? 'critical' : 'warning',
      title: `${problemUnits.length} ambulance(s) flagged below full inventory readiness`,
      finding: problemUnits
        .map(
          (u) =>
            `${u.ambulanceId} (${u.score}% - ${u.status}: ${u.expiredCount} expired, ${u.lowStockCount + u.outOfStockCount} shortages, ${u.unresolvedDiscrepancies} unresolved discrepancies)`
        )
        .join('; '),
      recommendation:
        'Assign Inventory Manager audit and EMT physical verification on the lowest-scoring vehicles before next dispatch rotation.',
      affectedUnits: problemUnits.map((u) => u.ambulanceId),
    });
  }

  // 4. Replenishment trend & bottleneck analysis
  const pendingReqs = state.replenishments.filter(
    (r) => r.status === 'Pending' || r.status === 'Approved' || r.status === 'Processing'
  );
  if (pendingReqs.length > 0) {
    const criticalReqs = pendingReqs.filter((r) => r.priority === 'Critical');
    insights.push({
      id: 'INS-REPLENISH',
      category: 'Replenishment Trend',
      severity: criticalReqs.length > 0 ? 'warning' : 'advisory',
      title: `${pendingReqs.length} open replenishment request(s) awaiting completion`,
      finding: `${criticalReqs.length} request(s) carry Critical priority. Most requested categories reflect trauma consumables and emergency medications.`,
      recommendation:
        'Consolidate open approvals into a central depot dispatch batch to reduce turnaround delay across stations.',
      affectedUnits: Array.from(new Set(pendingReqs.map((r) => r.ambulanceId))),
    });
  }

  // 5. Category distribution balance
  const catCounts: Record<string, number> = {};
  for (const item of state.inventory) {
    catCounts[item.category] = (catCounts[item.category] || 0) + calculateUsableQuantity(item, now);
  }
  const sortedCats = Object.entries(catCounts).sort((a, b) => a[1] - b[1]);
  if (sortedCats.length >= 2) {
    const lowestCat = sortedCats[0];
    const highestCat = sortedCats[sortedCats.length - 1];
    insights.push({
      id: 'INS-DIST',
      category: 'Distribution Pattern',
      severity: 'advisory',
      title: 'Supply distribution variance across clinical categories',
      finding: `Usable stock volume is highest in "${highestCat[0]}" (${highestCat[1]} units) and lowest in "${lowestCat[0]}" (${lowestCat[1]} units).`,
      recommendation:
        'Review par-level balance in Settings and redistribute surplus non-expired kits between standby and active ALS units.',
      affectedUnits: state.ambulances.map((a) => a.id),
    });
  }

  return {
    generatedAt: now.toISOString(),
    engine: 'Rule-Based Analytical Engine',
    summary: `Analyzed ${state.inventory.length} inventory batches across ${state.ambulances.length} ambulances, ${state.verifications.length} verification logs, and ${state.replenishments.length} replenishment requests. Identified ${insights.filter((i) => i.severity === 'critical').length} critical and ${insights.filter((i) => i.severity === 'warning').length} warning operational priorities.`,
    insights,
    disclaimer:
      'Operational logistics guidance only. AI insights analyze supply counts, expiry dates, and verification logs—they do not prescribe medicines, determine treatment, or make clinical decisions.',
  };
}
