/** The wall-clock time in an IANA zone ("14:05"), or null when the zone is
 *  empty or this browser does not know it. */
export function timeInZone(zone: string, now: Date): string | null {
  if (!zone.trim()) return null;
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: zone.trim(),
      hour: "numeric",
      minute: "2-digit",
    }).format(now);
  } catch {
    return null;
  }
}
