import { DataAPIClient } from "@datastax/astra-db-ts";
import { getEnv } from "./config";

export function getDb() {
  const client = new DataAPIClient(getEnv("ASTRA_DB_APPLICATION_TOKEN"));
  return client.db(getEnv("ASTRA_DB_API_ENDPOINT"), {
    namespace: getEnv("ASTRA_DB_NAMESPACE"),
  });
}

export function getCollection() {
  return getDb().collection(getEnv("ASTRA_DB_COLLECTION"));
}
