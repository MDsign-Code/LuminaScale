import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { CloudWorkspaceSnapshot, UpscaleModel, ScaleFactor, UserPreset } from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signOutCloud(): Promise<void> {
  await signOut(auth);
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const VALID_MODELS = new Set<UpscaleModel>([
  'esr-ultra',
  'portrait-restore',
  'anime-hd',
  'document-crisp',
]);
const VALID_SCALES = new Set<ScaleFactor>([2, 4, 8]);

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (!cleaned || !VALID_ID_REGEX.test(cleaned)) {
    return `id_${Date.now()}`;
  }
  return cleaned;
}

function clampInt(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function timestampToMs(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number') return ts;
  return Date.now();
}

export interface CloudUserProfile {
  ownerId: string;
  displayName: string;
  theme: 'dark' | 'light';
  encryptionEnabled: boolean;
  vaultVerifier: string;
}

export async function ensureUserVaultProfile(
  user: User,
  defaults: { theme: 'dark' | 'light'; encryptionEnabled: boolean; vaultVerifier: string }
): Promise<CloudUserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        ownerId: String(data.ownerId ?? user.uid),
        displayName: String(data.displayName ?? user.displayName ?? 'Pengguna Studio'),
        theme: data.theme === 'light' ? 'light' : 'dark',
        encryptionEnabled: Boolean(data.encryptionEnabled),
        vaultVerifier: String(data.vaultVerifier ?? ''),
      };
    }

    const displayName = (user.displayName || user.email?.split('@')[0] || 'Pengguna Studio').slice(0, 80);
    const payload = {
      ownerId: user.uid,
      displayName,
      theme: defaults.theme,
      encryptionEnabled: defaults.encryptionEnabled,
      vaultVerifier: defaults.vaultVerifier.slice(0, 1024),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      ownerId: user.uid,
      displayName,
      theme: defaults.theme,
      encryptionEnabled: defaults.encryptionEnabled,
      vaultVerifier: defaults.vaultVerifier.slice(0, 1024),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncVaultVerifierToCloud(
  user: User,
  encryptionEnabled: boolean,
  vaultVerifier: string
): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    await updateDoc(ref, {
      encryptionEnabled,
      vaultVerifier: vaultVerifier.slice(0, 1024),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncThemeToCloud(user: User, theme: 'dark' | 'light'): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    await updateDoc(ref, {
      theme,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function savePresetToCloud(user: User, preset: UserPreset): Promise<void> {
  const safeId = sanitizeId(preset.id);
  const path = `users/${user.uid}/presets/${safeId}`;
  const ref = doc(db, 'users', user.uid, 'presets', safeId);

  const safeModel: UpscaleModel = VALID_MODELS.has(preset.model) ? preset.model : 'esr-ultra';
  const safeScale: ScaleFactor = VALID_SCALES.has(preset.scale) ? preset.scale : 2;
  const safeName = preset.name.trim().slice(0, 64) || 'Preset Kustom';
  const safeEncryptedPayload = (preset.encryptedPayload ?? '').slice(0, 4096);

  try {
    await setDoc(ref, {
      ownerId: user.uid,
      name: safeName,
      encrypted: Boolean(preset.encrypted),
      encryptedPayload: safeEncryptedPayload,
      model: safeModel,
      scale: safeScale,
      sharpness: clampInt(preset.sharpness, 0, 100),
      denoise: clampInt(preset.denoise, 0, 100),
      detailRecovery: clampInt(preset.detailRecovery, 0, 100),
      clarity: clampInt(preset.clarity, 0, 100),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deletePresetFromCloud(user: User, presetId: string): Promise<void> {
  const safeId = sanitizeId(presetId);
  const path = `users/${user.uid}/presets/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'presets', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCloudPresets(
  uid: string,
  onData: (presets: UserPreset[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/presets`;
  const q = query(
    collection(db, 'users', uid, 'presets'),
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: UserPreset[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          name: String(data.name ?? 'Preset'),
          encrypted: Boolean(data.encrypted),
          encryptedPayload: String(data.encryptedPayload ?? ''),
          model: VALID_MODELS.has(data.model) ? (data.model as UpscaleModel) : 'esr-ultra',
          scale: VALID_SCALES.has(data.scale) ? (data.scale as ScaleFactor) : 2,
          sharpness: clampInt(Number(data.sharpness ?? 60), 0, 100),
          denoise: clampInt(Number(data.denoise ?? 24), 0, 100),
          detailRecovery: clampInt(Number(data.detailRecovery ?? 48), 0, 100),
          clarity: clampInt(Number(data.clarity ?? 18), 0, 100),
          createdAtMs: timestampToMs(data.createdAt),
          syncedToCloud: true,
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveEncryptedSnapshotToCloud(
  user: User,
  snapshot: {
    id: string;
    title: string;
    encryptedPayload: string;
    itemCount: number;
    formatSummary: string;
  }
): Promise<void> {
  const safeId = sanitizeId(snapshot.id);
  const path = `users/${user.uid}/snapshots/${safeId}`;
  const ref = doc(db, 'users', user.uid, 'snapshots', safeId);

  if (snapshot.encryptedPayload.length < 16 || snapshot.encryptedPayload.length > 180000) {
    throw new Error('Ukuran snapshot terenkripsi melebihi batas dokumen cloud (180 KB).');
  }

  try {
    await setDoc(ref, {
      ownerId: user.uid,
      title: snapshot.title.trim().slice(0, 80) || 'Snapshot Studio',
      encrypted: true,
      encryptedPayload: snapshot.encryptedPayload,
      itemCount: clampInt(snapshot.itemCount, 1, 50),
      formatSummary: snapshot.formatSummary.slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSnapshotFromCloud(user: User, snapshotId: string): Promise<void> {
  const safeId = sanitizeId(snapshotId);
  const path = `users/${user.uid}/snapshots/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'snapshots', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCloudSnapshots(
  uid: string,
  onData: (snapshots: CloudWorkspaceSnapshot[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/snapshots`;
  const q = query(
    collection(db, 'users', uid, 'snapshots'),
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(30)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: CloudWorkspaceSnapshot[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          title: String(data.title ?? 'Snapshot'),
          encrypted: Boolean(data.encrypted),
          encryptedPayload: String(data.encryptedPayload ?? ''),
          itemCount: clampInt(Number(data.itemCount ?? 1), 1, 50),
          formatSummary: String(data.formatSummary ?? ''),
          createdAtMs: timestampToMs(data.createdAt),
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
