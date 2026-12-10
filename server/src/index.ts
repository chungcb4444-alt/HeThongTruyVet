import { loadConfig } from "./config.ts"
import { openDatabase } from "./db/connection.ts"
import { applySchema } from "./db/schema.ts"
import { seedDatabase } from "./db/seed.ts"
import { buildApp } from "./app.ts"

const config = loadConfig()
const db = openDatabase(config.databasePath)
applySchema(db)

const countRow = db.prepare("SELECT COUNT(*) AS cnt FROM accounts").get() as {
  cnt: number
}
if (countRow.cnt === 0 && config.nodeEnv !== "production") {
  await seedDatabase(db, {
    now: new Date(config.demoSeedNow),
    defaultPassword: config.demoDefaultPassword,
    nodeEnv: config.nodeEnv,
  })
}

const app = await buildApp({
  db,
  config,
  logger: { level: config.nodeEnv === "production" ? "info" : "warn" },
})

const shutdown = async () => {
  await app.close()
  db.close()
  process.exit(0)
}
process.on("SIGINT", shutdown)
process.on("SIGTERM", shutdown)

await app.listen({ port: config.port, host: config.host })
console.log(`ScamGraph server listening at http://${config.host}:${config.port}`)
