/** Random UUID v4 — used as the id of every record (ready for future sync). */
export const newId = (): string => crypto.randomUUID()
