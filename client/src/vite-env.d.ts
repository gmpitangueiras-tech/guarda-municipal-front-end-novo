/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_OFFLINE_VAULT_ENABLED?: string;
  readonly VITE_OFFLINE_PILOT_PROFILE_IDS?: string;
  readonly VITE_OFFLINE_VAULT_MAX_BYTES?: string;
}
