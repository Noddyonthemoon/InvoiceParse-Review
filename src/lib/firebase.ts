import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut as fbSignOut,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  getDocs,
  collection,
  deleteDoc,
  query,
  where,
  limit,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  ExtractedInvoice,
  ValidationResult,
  SavedInvoiceDocument,
} from '../types/invoice';
import { deleteReceiptFile } from './receiptFileStore';

// Use the provisioned Firebase project config from firebase-applet-config.json
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);

async function testConnection() {
  if (typeof window === 'undefined') return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch {
    // Silent fallback: workspace persistence uses localStorage if Firestore is offline or restricted
  }
}
testConnection();

export interface UserProfile {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  isAnonymous: boolean;
  createdAt?: string;
}

const ACTIVE_USER_KEY = 'invoiceguard_active_user_v1';

function isGuestUserId(userId?: string | null): boolean {
  return !userId || userId === 'guest' || userId.startsWith('guest_');
}

function getLocalInvoicesKey(userId?: string | null): string {
  return isGuestUserId(userId) ? 'invoices_guest' : `invoices_${userId}`;
}

export function getOrCreateGuestUser(): UserProfile {
  if (typeof window !== 'undefined') {
    const savedActive = localStorage.getItem(ACTIVE_USER_KEY);
    if (savedActive) {
      try {
        const parsed = JSON.parse(savedActive);
        if (parsed && parsed.uid && !parsed.isAnonymous) {
          if (auth.currentUser && auth.currentUser.uid === parsed.uid) {
            return parsed;
          }
        }
      } catch {
        // Ignore malformed local profile cache
      }
    }
  }

  return {
    uid: 'guest',
    displayName: 'Guest Reviewer',
    email: null,
    photoURL: null,
    isAnonymous: true,
  };
}

export async function saveUserProfile(profile: UserProfile): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(ACTIVE_USER_KEY, JSON.stringify(profile));
    } catch {
      // Ignore storage quota errors
    }
  }
  if (!auth.currentUser || auth.currentUser.uid !== profile.uid) {
    return;
  }
  try {
    const userRef = doc(db, 'users', profile.uid, 'profile', 'info');
    await setDoc(
      userRef,
      {
        uid: profile.uid,
        displayName: profile.displayName,
        email: profile.email,
        photoURL: profile.photoURL,
        isAnonymous: profile.isAnonymous,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch {
    // Silent fallback to localStorage profile cache on permission/offline errors
  }
}

export async function loadUserProfile(uid: string): Promise<UserProfile | null> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    return null;
  }
  try {
    const userRef = doc(db, 'users', uid, 'profile', 'info');
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
  } catch {
    // Silent fallback to localStorage cache on permission/offline errors
  }

  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(ACTIVE_USER_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as UserProfile;
        if (parsed?.uid === uid) return parsed;
      }
    } catch {
      // Ignore malformed cache
    }
  }
  return null;
}

export async function signInWithGoogle(): Promise<UserProfile> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const existing = await loadUserProfile(result.user.uid);
    const profile: UserProfile = {
      uid: result.user.uid,
      displayName: result.user.displayName || result.user.email?.split('@')[0] || 'Reviewer',
      email: result.user.email,
      photoURL: result.user.photoURL,
      isAnonymous: false,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };
    await saveUserProfile(profile);
    return profile;
  } catch (err: any) {
    console.warn('Google sign-in error:', err.code, err.message);
    if (err.code === 'auth/unauthorized-domain') {
      throw new Error(
        `Domain (${window.location.hostname}) is not yet authorized in Firebase Auth settings for project ${firebaseConfig.projectId}.`
      );
    }
    if (err.code === 'auth/popup-blocked' || err.code === 'auth/popup-closed-by-user') {
      throw new Error(
        'Sign-in popup was closed or blocked by your browser. Please allow popups and try again.'
      );
    }
    throw new Error(err.message || 'Authentication failed. Please try again.');
  }
}

export async function createUserAccount(params: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<UserProfile> {
  const cleanEmail = params.email.toLowerCase().trim();
  const name = params.displayName?.trim() || cleanEmail.split('@')[0];

  try {
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
    if (name) {
      try {
        await updateProfile(cred.user, { displayName: name });
      } catch {
        // Non-fatal profile display name update
      }
    }
    const profile: UserProfile = {
      uid: cred.user.uid,
      displayName: name,
      email: cleanEmail,
      photoURL: null,
      isAnonymous: false,
      createdAt: new Date().toISOString(),
    };
    await saveUserProfile(profile);
    return profile;
  } catch (err: any) {
    if (err.code === 'auth/operation-not-allowed' || err.code === 'auth/configuration-not-found') {
      throw new Error(
        'Email/Password sign-in is not enabled in Firebase Console. Please use "Continue with Google".'
      );
    }
    if (err.code === 'auth/email-already-in-use') {
      throw new Error('This email is already registered. Please sign in instead.');
    }
    if (err.code === 'auth/invalid-email') {
      throw new Error('Please enter a valid email address.');
    }
    if (err.code === 'auth/weak-password') {
      throw new Error('Password must be at least 6 characters long.');
    }
    throw new Error(err.message || 'Failed to create account.');
  }
}

export async function loginUserAccount(params: {
  email: string;
  password: string;
}): Promise<UserProfile> {
  const cleanEmail = params.email.toLowerCase().trim();

  try {
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, params.password);
    const existing = await loadUserProfile(cred.user.uid);
    const profile: UserProfile = existing || {
      uid: cred.user.uid,
      displayName: cred.user.displayName || cleanEmail.split('@')[0],
      email: cred.user.email,
      photoURL: cred.user.photoURL,
      isAnonymous: false,
    };
    await saveUserProfile(profile);
    return profile;
  } catch (err: any) {
    if (err.code === 'auth/operation-not-allowed' || err.code === 'auth/configuration-not-found') {
      throw new Error(
        'Email/Password sign-in is not enabled in Firebase Console. Please use "Continue with Google".'
      );
    }
    if (
      err.code === 'auth/user-not-found' ||
      err.code === 'auth/wrong-password' ||
      err.code === 'auth/invalid-credential'
    ) {
      throw new Error('Invalid email or password.');
    }
    throw new Error(err.message || 'Login failed.');
  }
}

export async function logOut(): Promise<UserProfile> {
  try {
    await fbSignOut(auth);
  } catch {
    // Ignore sign-out errors
  }
  if (typeof window !== 'undefined') {
    localStorage.removeItem(ACTIVE_USER_KEY);
  }
  return getOrCreateGuestUser();
}

export function generateInvoiceId(extracted: ExtractedInvoice): string {
  const cleanVendor = (extracted.vendor || 'invoice')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 28);
  const cleanInv = (extracted.invoice_number || 'doc')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24);
  const suffix = Date.now().toString(36);
  return `${cleanVendor || 'inv'}_${cleanInv || 'doc'}_${suffix}`;
}

function readLocalInvoices(userId: string): SavedInvoiceDocument[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getLocalInvoicesKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalInvoices(userId: string, list: SavedInvoiceDocument[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getLocalInvoicesKey(userId), JSON.stringify(list));
  } catch {
    // Ignore localStorage quota failures
  }
}

function sortInvoicesDesc(list: SavedInvoiceDocument[]): SavedInvoiceDocument[] {
  return [...list].sort(
    (a, b) =>
      new Date(b.updatedAt || b.createdAt).getTime() -
      new Date(a.updatedAt || a.createdAt).getTime()
  );
}

/**
 * Persists an extracted & validated invoice under users/{uid}/invoices/{invoiceId}
 * when signed into Firebase Auth. Automatically and silently falls back to browser
 * localStorage (`invoices_${uid}` or `invoices_guest`) on permission or offline errors.
 */
export async function saveInvoiceToFirestore(
  userId: string,
  extracted: ExtractedInvoice,
  validation: ValidationResult,
  sourcePreview?: SavedInvoiceDocument['sourcePreview'],
  existingId?: string,
  existingCreatedAt?: string
): Promise<{ doc: SavedInvoiceDocument; storage: 'firestore' | 'local' }> {
  const invoiceId = existingId || generateInvoiceId(extracted);
  const nowIso = new Date().toISOString();

  const invoiceDoc: SavedInvoiceDocument = {
    id: invoiceId,
    userId,
    extracted,
    validation,
    ...(sourcePreview ? { sourcePreview } : {}),
    createdAt: existingCreatedAt || nowIso,
    updatedAt: nowIso,
  };

  let storage: 'firestore' | 'local' = 'local';
  const isFirebaseAuthenticated = Boolean(
    !isGuestUserId(userId) && auth.currentUser && auth.currentUser.uid === userId
  );

  if (isFirebaseAuthenticated) {
    try {
      const ref = doc(db, 'users', userId, 'invoices', invoiceId);
      await setDoc(ref, invoiceDoc);
      storage = 'firestore';
    } catch {
      // Silently fall back to localStorage (`invoices_${uid}`) on permission/offline errors
      storage = 'local';
    }
  }

  const current = readLocalInvoices(userId).filter((i) => i.id !== invoiceId);
  writeLocalInvoices(userId, [invoiceDoc, ...current]);
  return { doc: invoiceDoc, storage };
}

export async function getUserInvoices(userId: string): Promise<SavedInvoiceDocument[]> {
  const isFirebaseAuthenticated = Boolean(
    !isGuestUserId(userId) && auth.currentUser && auth.currentUser.uid === userId
  );

  if (isFirebaseAuthenticated) {
    try {
      const invoicesRef = collection(db, 'users', userId, 'invoices');
      const q = query(invoicesRef, where('userId', '==', userId), limit(50));
      const snapshot = await getDocs(q);

      const mergedById = new Map<string, SavedInvoiceDocument>();
      for (const localItem of readLocalInvoices(userId)) {
        mergedById.set(localItem.id, localItem);
      }
      snapshot.forEach((d) => {
        const cloudItem = d.data() as SavedInvoiceDocument;
        const existing = mergedById.get(cloudItem.id);
        if (!existing) {
          mergedById.set(cloudItem.id, cloudItem);
        } else {
          const cloudTime = new Date(cloudItem.updatedAt || cloudItem.createdAt).getTime();
          const localTime = new Date(existing.updatedAt || existing.createdAt).getTime();
          if (cloudTime >= localTime) {
            mergedById.set(cloudItem.id, cloudItem);
          }
        }
      });

      const merged = sortInvoicesDesc(Array.from(mergedById.values()));
      writeLocalInvoices(userId, merged);
      return merged;
    } catch {
      // Silently fall back to localStorage (`invoices_${uid}`) on permission/offline errors
    }
  }

  return sortInvoicesDesc(readLocalInvoices(userId));
}

export async function deleteInvoice(userId: string, invoiceId: string): Promise<void> {
  const isFirebaseAuthenticated = Boolean(
    !isGuestUserId(userId) && auth.currentUser && auth.currentUser.uid === userId
  );
  if (isFirebaseAuthenticated) {
    try {
      await deleteDoc(doc(db, 'users', userId, 'invoices', invoiceId));
    } catch {
      // Silently continue to local removal on permission/offline errors
    }
  }
  const remaining = readLocalInvoices(userId).filter((i) => i.id !== invoiceId);
  writeLocalInvoices(userId, remaining);
  await deleteReceiptFile(userId, invoiceId);
}
