// The notifications of the stories.
import type { Seed } from 'test-app/tests/notifications/demo'

export const SEED: Seed[] = [
  { verb: 'commented', actor: 'u2', target: 'Launch plan', minutesAgo: 50 },
  { verb: 'mentioned', actor: 'u3', target: 'Roadmap', minutesAgo: 30 },
  { verb: 'assigned', actor: 'u4', target: 'Bug triage', minutesAgo: 20, read: true },
  { verb: 'replied', actor: 'u2', target: 'Launch plan', minutesAgo: 10 },
  { verb: 'edited', actor: 'u3', target: 'Release notes', minutesAgo: 5, read: true },
]
