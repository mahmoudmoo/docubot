/** Jest globalTeardown: stops the Testcontainers database started by global-setup.ts. */
export default async function globalTeardown(): Promise<void> {
  await globalThis.__PG_CONTAINER__?.stop();
}
