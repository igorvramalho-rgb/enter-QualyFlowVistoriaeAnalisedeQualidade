import { useSyncExternalStore } from "react";
import { pastaLocalStatus, subscribePastaLocal } from "@/lib/local-folder";

/** Estado reativo da pasta local (para telas e indicador do cabeçalho). */
export function usePastaLocalStatus() {
  return useSyncExternalStore(subscribePastaLocal, pastaLocalStatus, pastaLocalStatus);
}
