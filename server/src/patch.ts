// Zod 4 applies defaults even inside optional fields. PATCH must never
// overwrite omitted columns with creation defaults.
export function parsePatch<T extends object>(
  schema: { parse(input: unknown): T },
  input: unknown,
): T {
  const changes = schema.parse(input);
  for (const key of Object.keys(changes)) {
    if (!Object.prototype.hasOwnProperty.call(input, key)) {
      delete changes[key as keyof T];
    }
  }
  return changes;
}
