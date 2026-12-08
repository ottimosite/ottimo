// Pure implementations of the Core Web Vitals calculations, following
// Google's web-vitals reference library (Apache-2.0, GoogleChrome/web-vitals):
//
// - CLS: layout-shift entries are grouped into session windows. A new
//   window starts when a shift arrives 1s or more after the previous
//   shift, or 5s or more after the first shift in the current window.
//   CLS is the largest session-window sum. Shifts with hadRecentInput
//   are excluded. See web-vitals src/lib/LayoutShiftManager.ts.
// - INP: event entries are grouped by interactionId; an interaction's
//   latency is the longest event duration in the group; INP is the
//   estimated p98 longest interaction — the longest interaction when
//   there are fewer than 50 interactions, the 2nd longest at 50–99,
//   and so on. Entries with no interactionId are not part of an
//   interaction and are ignored. See web-vitals
//   src/lib/InteractionManager.ts.
//
// The collector reads the raw entries from the performance timeline
// buffer and computes the metrics here, in Node, so the maths is
// unit-testable instead of buried in a serialised in-page script.
//
// A lab page load performs no user interactions, so a real INP cannot
// be observed — in that case computeInp returns undefined and the
// metric is reported as unavailable downstream (the rules engine marks
// it 'unavailable' and the report shows 'Not measured') instead of a
// fabricated number. No synthetic interactions are dispatched: a single
// scripted click is not a representative user interaction, it cannot
// produce a p98, and it can trigger navigation or other side effects
// on the audited page. Measuring INP properly needs real user field
// data (for example CrUX) or a dedicated interaction pass — future
// work, not this fix.

export interface LayoutShiftEntry {
  startTime: number
  value: number
  hadRecentInput?: boolean
}

export interface EventTimingEntry {
  startTime: number
  duration: number
  interactionId?: number
}

export function computeCls(entries: Array<LayoutShiftEntry> | undefined): number {
  const shifts = [...(entries ?? [])]
    .filter(entry => !entry.hadRecentInput)
    .sort((a, b) => a.startTime - b.startTime)
  let cls = 0
  let sessionValue = 0
  let firstEntry: LayoutShiftEntry | undefined
  let lastEntry: LayoutShiftEntry | undefined
  for (const entry of shifts) {
    if (
      sessionValue &&
      firstEntry &&
      lastEntry &&
      entry.startTime - lastEntry.startTime < 1000 &&
      entry.startTime - firstEntry.startTime < 5000
    ) {
      sessionValue += entry.value
    } else {
      sessionValue = entry.value
      firstEntry = entry
    }
    lastEntry = entry
    if (sessionValue > cls) cls = sessionValue
  }
  return cls
}

export function computeInp(entries: Array<EventTimingEntry> | undefined): number | undefined {
  const events = (entries ?? []).filter(entry => entry.interactionId)
  if (events.length === 0) return undefined
  const latencies = new Map<number, number>()
  for (const entry of events) {
    const id = entry.interactionId as number
    latencies.set(id, Math.max(latencies.get(id) ?? 0, entry.duration))
  }
  const sorted = [...latencies.values()].sort((a, b) => b - a)
  // The reference implementation indexes into the longest-interaction
  // list by floor(totalInteractions / 50); the distinct interaction
  // ids seen in the buffer are the interaction count available here.
  const candidateIndex = Math.min(sorted.length - 1, Math.floor(latencies.size / 50))
  return sorted[candidateIndex]
}
