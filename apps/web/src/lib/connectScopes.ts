/** OAuth scopes the MCP connector offers, with the wording shown on consent. */
export type Scope =
  | 'brain:read'
  | 'brain:write'
  | 'fitness:read'
  | 'fitness:write'

export const SCOPE_LABELS: Record<Scope, string> = {
  'brain:read': 'Read notes, calendar, tasks, memories and wardrobe',
  'brain:write': 'Propose changes (you approve each one in Second Brain)',
  'fitness:read': 'Read workouts, meals and body metrics',
  'fitness:write': 'Propose workout, meal and body-metric changes',
}
