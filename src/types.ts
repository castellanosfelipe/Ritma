export interface User {
  id: string
  name: string
  email: string
  demo: boolean
  theme: 'light' | 'dark'
  timezone: string
}
export interface Plan {
  from: string
  goal: number
  frequency: 'daily' | 'weekly'
  days: number[]
  status: 'active' | 'paused' | 'archived'
}
export interface Habit {
  id: string
  name: string
  description: string
  category: string
  icon: string
  color: string
  startDate: string
  type: 'time' | 'count'
  unit: string
  plans: Plan[]
}
export interface Entry {
  id: string
  habitId: string
  date: string
  value: number
  note: string
  createdAt: string
}
export interface Timer {
  id: string
  habitId: string
  startedAt: number | null
  elapsed: number
  date: string
}
export interface Snapshot {
  user: User
  habits: Habit[]
  entries: Entry[]
  timer: Timer | null
}
export type HabitInput = Omit<Habit, 'id' | 'plans'> & Omit<Plan, 'from'>
export type Mutate = (path: string, body?: unknown, method?: string) => Promise<Snapshot>
