/** One bot's place in its space's reporting chart. */
export type ChartRow = { id: string; managerBotId?: string | null };

/** The ids of the bots below `botId`: its reports, theirs, and so on. */
export function botsBelow(rows: readonly ChartRow[], botId: string): string[] {
  const reports = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.managerBotId) continue;
    reports.set(row.managerBotId, [...(reports.get(row.managerBotId) ?? []), row.id]);
  }
  const below: string[] = [];
  const seen = new Set([botId]);
  const queue = [botId];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    for (const id of reports.get(next) ?? []) {
      if (seen.has(id)) continue;
      seen.add(id);
      below.push(id);
      queue.push(id);
    }
  }
  return below;
}

/** The bots `botId` may report to: every other bot except the ones below it. */
export function managerChoices<Row extends ChartRow>(rows: readonly Row[], botId: string): Row[] {
  const below = new Set(botsBelow(rows, botId));
  return rows.filter((row) => row.id !== botId && !below.has(row.id));
}

/** `rows` without their reporting lines, each marked if it is `reader`'s manager or reports to it. */
export function chartRelations<Row extends ChartRow>(
  rows: readonly Row[],
  reader: ChartRow,
): Array<Omit<Row, "managerBotId"> & { relation?: "manager" | "report" }> {
  return rows.map(({ managerBotId, ...row }) => ({
    ...row,
    ...(row.id === reader.managerBotId
      ? { relation: "manager" as const }
      : managerBotId === reader.id
        ? { relation: "report" as const }
        : {}),
  }));
}
