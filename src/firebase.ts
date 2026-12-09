import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { DeviceType } from './types/chat.ts';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export type AuthMethod = 'phone' | 'google' | 'email';

export interface SyncUserProfileInput {
  name: string;
  about: string;
  avatarColor: string;
  avatarUrl?: string;
  deviceType: DeviceType;
  authMethod: AuthMethod;
  email?: string;
  phone?: string;
  hasPhoneVerified?: boolean;
}

const VALID_HEX = /^#[0-9a-fA-F]{6}$/;
const VALID_DEVICES = new Set<string>(['android', 'windows', 'web', 'mobile', 'desktop']);

export async function syncVerifiedUserToFirestore(input: SyncUserProfileInput): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return;
  }

  const uid = user.uid;
  const safeName = (input.name || user.displayName || 'REDTEXT User').trim().slice(0, 32) || 'User';
  const safeAbout = (input.about || 'Hey there! I am using REDTEXT.').trim().slice(0, 120);
  const safeColor = VALID_HEX.test(input.avatarColor) ? input.avatarColor : '#10b981';
  const safeDevice = VALID_DEVICES.has(input.deviceType) ? input.deviceType : 'web';
  const safeMethod: AuthMethod =
    input.authMethod === 'google' || input.authMethod === 'email' ? input.authMethod : 'phone';
  const safeAvatarUrl =
    typeof input.avatarUrl === 'string' && input.avatarUrl.length <= 200000
      ? input.avatarUrl
      : undefined;
  const safeEmail = (input.email || user.email || '').trim().slice(0, 160);
  const safePhone = (input.phone || '').trim().slice(0, 24);
  const hasPhoneVerified = Boolean(input.hasPhoneVerified || safePhone);

  const publicPath = `publicProfiles/${uid}`;
  const publicRef = doc(db, 'publicProfiles', uid);
  try {
    const existingPublic = await getDoc(publicRef);
    const publicPayload: Record<string, unknown> = {
      uid,
      name: safeName,
      about: safeAbout,
      avatarColor: safeColor,
      deviceType: safeDevice,
      authMethod: safeMethod,
      hasPhoneVerified,
      updatedAt: serverTimestamp(),
      ...(safeAvatarUrl ? { avatarUrl: safeAvatarUrl } : {}),
    };
    if (!existingPublic.exists()) {
      publicPayload.createdAt = serverTimestamp();
      await setDoc(publicRef, publicPayload);
    } else {
      publicPayload.createdAt = existingPublic.data()?.createdAt || serverTimestamp();
      await setDoc(publicRef, publicPayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }

  const privatePath = `users/${uid}/private/info`;
  const privateRef = doc(db, 'users', uid, 'private', 'info');
  try {
    const existingPrivate = await getDoc(privateRef);
    const privatePayload: Record<string, unknown> = {
      uid,
      email: safeEmail,
      phone: safePhone,
      updatedAt: serverTimestamp(),
      ...(hasPhoneVerified ? { phoneVerifiedAt: Date.now() } : {}),
    };
    if (!existingPrivate.exists()) {
      privatePayload.createdAt = serverTimestamp();
      await setDoc(privateRef, privatePayload);
    } else {
      privatePayload.createdAt = existingPrivate.data()?.createdAt || serverTimestamp();
      await setDoc(privateRef, privatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function fetchVerifiedUserFromFirestore(): Promise<{
  name?: string;
  about?: string;
  avatarColor?: string;
  avatarUrl?: string;
  deviceType?: DeviceType;
  phone?: string;
  email?: string;
} | null> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;

  const uid = user.uid;
  const result: {
    name?: string;
    about?: string;
    avatarColor?: string;
    avatarUrl?: string;
    deviceType?: DeviceType;
    phone?: string;
    email?: string;
  } = {};

  const publicPath = `publicProfiles/${uid}`;
  try {
    const pubSnap = await getDoc(doc(db, 'publicProfiles', uid));
    if (pubSnap.exists()) {
      const data = pubSnap.data();
      if (typeof data.name === 'string') result.name = data.name;
      if (typeof data.about === 'string') result.about = data.about;
      if (typeof data.avatarColor === 'string') result.avatarColor = data.avatarColor;
      if (typeof data.avatarUrl === 'string') result.avatarUrl = data.avatarUrl;
      if (typeof data.deviceType === 'string') result.deviceType = data.deviceType as DeviceType;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, publicPath);
  }

  const privatePath = `users/${uid}/private/info`;
  try {
    const privSnap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
    if (privSnap.exists()) {
      const data = privSnap.data();
      if (typeof data.phone === 'string' && data.phone) result.phone = data.phone;
      if (typeof data.email === 'string' && data.email) result.email = data.email;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, privatePath);
  }

  return Object.keys(result).length > 0 ? result : null;
}

export {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  firebaseSignOut,
  onAuthStateChanged,
};
export type { FirebaseUser };
