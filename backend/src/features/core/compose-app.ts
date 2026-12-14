import { CheatDaysLogic } from "../cheat-days/logic/cheat-days-logic.js";
import { CheatDaysStorage } from "../cheat-days/storage/cheat-days-storage.js";
import { PlannedEntriesLogic } from "../entries/logic/planned-entries-logic.js";
import { AuthConnectionsLogic } from "../auth/logic/auth-connections-logic.js";
import { AuthOAuthLogic } from "../auth/logic/auth-oauth-logic.js";
import { AuthOAuthTokenLogic } from "../auth/logic/auth-oauth-token-logic.js";
import { AuthPasskeyLogic } from "../auth/logic/auth-passkey-logic.js";
import { AuthPasskeyManageLogic } from "../auth/logic/auth-passkey-manage-logic.js";
import { AuthSessionLogic } from "../auth/logic/auth-session-logic.js";
import { AuthStorage } from "../auth/storage/auth-storage.js";
import { EntriesLogic } from "../entries/logic/entries-logic.js";
import { EntryReadsLogic } from "../entries/logic/entry-reads-logic.js";
import { SavedEntriesLogic } from "../entries/logic/saved-entries-logic.js";
import { EntriesStorage } from "../entries/storage/entries-storage.js";
import { PhotoCleanupLogic } from "../entries/logic/photo-cleanup-logic.js";
import { SkippedDaysStorage } from "../entries/storage/skipped-days-storage.js";
import { PhotosStorage } from "../entries/storage/photos-storage.js";
import type { PhotoBucket } from "../entries/storage/types.js";
import { BlackBoxLogic } from "../black-box/logic/black-box-logic.js";
import { BlackBoxStorage } from "../black-box/storage/black-box-storage.js";
import { HealthLogic } from "../health/logic/health-logic.js";
import { HealthStorage } from "../health/storage/health-storage.js";
import { SettingsLogic } from "../settings/logic/settings-logic.js";
import { SettingsStorage } from "../settings/storage/settings-storage.js";
import { WeightsLogic } from "../weights/logic/weights-logic.js";
import { WeightsStorage } from "../weights/storage/weights-storage.js";
import { createRunAtomic } from "./database/atomic.js";
import type { D1Binding } from "./database/d1-binding.js";
import type { Database } from "./database/database.js";
import { cleanupLogic } from "./logic/lifecycle.js";
import type {
  App,
  AppConfig,
  BackendLogic,
  BackendServices,
  BackendStorage,
} from "./types.js";

interface ComposeAppProps {
  binding: D1Binding;
  db: Database;
  /** The bucket of the entry photos: R2 in the Worker, memory in a test. */
  photoBucket: PhotoBucket;
  services: BackendServices;
  config: AppConfig;
}

/** Every Storage class around one database. */
function createStorage({
  db,
  photoBucket,
}: Pick<ComposeAppProps, "db" | "photoBucket">): BackendStorage {
  return {
    auth: new AuthStorage({ db }),
    blackBox: new BlackBoxStorage({ db, photoBucket }),
    cheatDays: new CheatDaysStorage({ db }),
    entries: new EntriesStorage({ db }),
    health: new HealthStorage({ db }),
    entriesSkippedDays: new SkippedDaysStorage({ db }),
    entriesPhotos: new PhotosStorage({ bucket: photoBucket }),
    settings: new SettingsStorage({ db }),
    weights: new WeightsStorage({ db }),
  };
}

/**
 * Build Storage and Logic around the database and Services chosen by the live
 * or test root. Both roots share this wiring so they cannot drift apart.
 */
export function composeApp({
  binding,
  db,
  photoBucket,
  services,
  config,
}: ComposeAppProps): App {
  const storage = createStorage({ db, photoBucket });
  const atomic = createRunAtomic({ binding, storage });

  const logic: BackendLogic = {
    authConnections: new AuthConnectionsLogic({ storage, services, atomic }),
    authOAuth: new AuthOAuthLogic({ storage, services, atomic, config }),
    authOAuthToken: new AuthOAuthTokenLogic({
      storage,
      services,
      atomic,
      config,
    }),
    authPasskey: new AuthPasskeyLogic({ storage, services, atomic, config }),
    authPasskeyManage: new AuthPasskeyManageLogic({
      storage,
      services,
      atomic,
      config,
    }),
    authSession: new AuthSessionLogic({ storage, services, config }),
    blackBox: new BlackBoxLogic({ storage, services, atomic, config }),
    cheatDays: new CheatDaysLogic({ storage, services }),
    entries: new EntriesLogic({ storage, services, atomic }),
    entryReads: new EntryReadsLogic({ storage, services }),
    health: new HealthLogic({ storage, services }),
    photoCleanup: new PhotoCleanupLogic({ storage, services }),
    plannedEntries: new PlannedEntriesLogic({ storage, services, atomic }),
    savedEntries: new SavedEntriesLogic({ storage, services, atomic }),
    settings: new SettingsLogic({ storage, services, atomic }),
    weights: new WeightsLogic({ storage, services }),
  };

  return {
    storage,
    services,
    logic,
    config,
    atomic,
    async close() {
      try {
        await cleanupLogic({ logic });
      } finally {
        await db.destroy();
      }
    },
  };
}
