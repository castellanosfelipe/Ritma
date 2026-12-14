import { randomUUID } from 'node:crypto'
import { today } from './validation.mjs'
import { transaction } from './database.mjs'

const samples = [
  [
    'Lectura',
    'BookOpen',
    '#8055df',
    'Aprendizaje',
    30,
    18,
    [35, 30, 32, 30, 15, 40, 30, 23, 35, 10, 0, 30, 30, 40, 20],
  ],
  [
    'Beber agua',
    'Droplets',
    '#318ee3',
    'Salud',
    8,
    5,
    [8, 8, 9, 8, 8, 8, 9, 7, 8, 10, 8, 8, 5, 8, 10, 6, 8],
  ],
  [
    'Meditación',
    'Flower2',
    '#ef879f',
    'Bienestar',
    10,
    10,
    [10, 10, 10, 12, 12, 10, 0, 5, 10, 10, 0, 15, 10],
  ],
  ['Ejercicio', 'Dumbbell', '#f39b40', 'Salud', 45, 0, [20, 52, 0, 30, 45, 48, 35, 45, 10, 50, 0, 50]],
  [
    'Practicar inglés',
    'Languages',
    '#29ad88',
    'Aprendizaje',
    20,
    20,
    [25, 15, 20, 20, 0, 25, 10, 28, 20, 22, 0, 30, 25, 10],
  ],
]

export async function createDemo(db, zone) {
  const owner = randomUUID()
  const date = today(zone)
  const before = (days) => new Date(Date.parse(date) - days * 86_400_000).toISOString().slice(0, 10)
  const startDate = before(50)
  const habits = []
  const entries = []
  for (const [name, icon, color, category, goal, current, series] of samples) {
    const id = randomUUID()
    const water = icon === 'Droplets'
    const plan = {
      from: startDate,
      goal,
      frequency: 'daily',
      days: [1, 2, 3, 4, 5, 6, 7],
      status: 'active',
    }
    habits.push([
      owner,
      id,
      JSON.stringify({
        id,
        name,
        icon,
        color,
        category,
        description: '',
        type: water ? 'count' : 'time',
        unit: water ? 'vasos' : 'minutos',
        startDate,
        plans: [plan],
      }),
    ])
    for (let days = 50; days >= 0; days--) {
      const value = days ? series[(days - 1) % series.length] : current
      if (!value) continue
      const recorded = before(days)
      const note = days === 1 && icon === 'BookOpen' ? 'Terminé el capítulo antes de dormir.' : ''
      const created = days ? recorded + 'T18:00:00.000Z' : new Date().toISOString()
      entries.push([owner, randomUUID(), id, recorded, value, note, created])
    }
  }

  // Send one parameterized batch per table, even for the full demo history.
  return transaction(
    db,
    async (tx) => {
      const user = await tx
        .prepare(
          `INSERT INTO users (id, name, email, timezone, demo)
                  VALUES (?, ?, ?, ?, 1) RETURNING id, epoch`
        )
        .get(owner, 'Valentina Torres', owner + '@demo.invalid', zone)
      const habitRows = habits.map(() => '(?, ?, ?)').join(', ')
      await tx.prepare(`INSERT INTO habits (owner, id, body) VALUES ${habitRows}`).run(...habits.flat())
      const entryRows = entries.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ')
      await tx
        .prepare(
          `INSERT INTO entries (owner, id, habitId, date, value, note, createdAt)
           VALUES ${entryRows}`
        )
        .run(...entries.flat())
      return user
    },
    owner
  )
}
