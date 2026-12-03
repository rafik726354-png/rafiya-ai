import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider, type AppCheck } from 'firebase/app-check';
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
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AgentTaskPlan,
  ChatMessage,
  Conversation,
  Language,
  UserSettings,
} from '../types/agent.ts';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

let appCheckInstance: AppCheck | null = null;
const configuredSiteKey =
  (import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY as string | undefined)?.trim() ||
  (firebaseConfig.recaptchaSiteKey || '').trim();

if (typeof window !== 'undefined' && configuredSiteKey) {
  try {
    appCheckInstance = initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(configuredSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    console.warn('Firebase App Check initialization skipped:', err);
  }
}

export const isAppCheckActive = (): boolean => Boolean(appCheckInstance);

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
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
  operationType: OperationTypeValue,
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

export async function testFirestoreConnection(): Promise<{ ok: boolean; offline: boolean }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true, offline: false };
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return { ok: false, offline: true };
    }
    return { ok: true, offline: false };
  }
}

export async function signInWithGooglePopup(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  await ensureUserProfile(cred.user, 'bn');
  return cred.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserProfile(user: User, language: Language): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: (user.displayName || 'RAFIYA User').slice(0, 120),
        email: (user.email || 'user@example.com').slice(0, 254),
        language,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCloudSettings(uid: string, settings: UserSettings): Promise<void> {
  const path = `users/${uid}/settings/preferences`;
  try {
    const ref = doc(db, 'users', uid, 'settings', 'preferences');
    await setDoc(ref, {
      ownerId: uid,
      language: settings.language,
      theme: settings.theme,
      provider: settings.provider || 'auto',
      autoFallback: Boolean(settings.autoFallback),
      model: settings.model.slice(0, 80),
      thinkingLevel: settings.thinkingLevel,
      voiceEngine: settings.voiceEngine,
      voiceName: settings.voiceName,
      voiceSpeed: Math.min(2, Math.max(0.5, settings.voiceSpeed)),
      autoSpeak: Boolean(settings.autoSpeak),
      termuxBridgeUrl: settings.termuxBridgeUrl.slice(0, 240),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudSettings(uid: string): Promise<Partial<UserSettings> | null> {
  const path = `users/${uid}/settings/preferences`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', 'preferences'));
    if (!snap.exists()) return null;
    const d = snap.data();
    const provider =
      d.provider === 'gemini' || d.provider === 'groq' || d.provider === 'openrouter'
        ? d.provider
        : 'auto';
    return {
      language: d.language === 'en' ? 'en' : 'bn',
      theme: d.theme === 'dark' ? 'dark' : 'light',
      provider,
      autoFallback: typeof d.autoFallback === 'boolean' ? d.autoFallback : true,
      model: typeof d.model === 'string' ? d.model : 'gemini-4-hydrogen',
      thinkingLevel: d.thinkingLevel || 'MEDIUM',
      voiceEngine: d.voiceEngine === 'device' ? 'device' : 'gemini',
      voiceName: d.voiceName || 'Kore',
      voiceSpeed: typeof d.voiceSpeed === 'number' ? d.voiceSpeed : 1,
      autoSpeak: Boolean(d.autoSpeak),
      termuxBridgeUrl: typeof d.termuxBridgeUrl === 'string' ? d.termuxBridgeUrl : '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

function toMillis(ts: unknown): number {
  if (ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export async function listCloudConversations(uid: string): Promise<Conversation[]> {
  const path = `users/${uid}/conversations`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || 'New Chat'),
        agentId: data.agentId || 'orchestrator',
        language: data.language === 'en' ? 'en' : 'bn',
        messageCount: Number(data.messageCount || 0),
        lastMessagePreview: String(data.lastMessagePreview || ''),
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertCloudConversation(uid: string, conv: Conversation, isNew: boolean): Promise<void> {
  const path = `users/${uid}/conversations/${conv.id}`;
  try {
    const ref = doc(db, 'users', uid, 'conversations', conv.id);
    if (isNew) {
      await setDoc(ref, {
        ownerId: uid,
        title: conv.title.slice(0, 160) || 'New Conversation',
        agentId: conv.agentId,
        language: conv.language,
        messageCount: Math.max(0, Math.min(10000, Math.floor(conv.messageCount))),
        lastMessagePreview: conv.lastMessagePreview.slice(0, 280),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: conv.title.slice(0, 160) || 'New Conversation',
        agentId: conv.agentId,
        language: conv.language,
        messageCount: Math.max(0, Math.min(10000, Math.floor(conv.messageCount))),
        lastMessagePreview: conv.lastMessagePreview.slice(0, 280),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteCloudConversation(uid: string, convId: string): Promise<void> {
  const path = `users/${uid}/conversations/${convId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'conversations', convId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listCloudMessages(uid: string, convId: string): Promise<ChatMessage[]> {
  const path = `users/${uid}/conversations/${convId}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations', convId, 'messages'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        conversationId: convId,
        role: data.role || 'assistant',
        content: String(data.content || ''),
        agentId: data.agentId || 'orchestrator',
        status: data.status || 'completed',
        createdAt: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudMessage(uid: string, msg: ChatMessage): Promise<void> {
  const path = `users/${uid}/conversations/${msg.conversationId}/messages/${msg.id}`;
  try {
    const ref = doc(db, 'users', uid, 'conversations', msg.conversationId, 'messages', msg.id);
    await setDoc(ref, {
      ownerId: uid,
      conversationId: msg.conversationId,
      role: msg.role,
      content: (msg.content || '(empty)').slice(0, 32000),
      agentId: msg.agentId.slice(0, 40),
      status: msg.status,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveCloudTask(uid: string, task: AgentTaskPlan, isNew: boolean): Promise<void> {
  const path = `users/${uid}/tasks/${task.id}`;
  try {
    const ref = doc(db, 'users', uid, 'tasks', task.id);
    const completedCount = task.steps.filter((s) => s.status === 'completed').length;
    if (isNew) {
      await setDoc(ref, {
        ownerId: uid,
        conversationId: task.conversationId,
        title: task.title.slice(0, 200) || 'Task',
        agentId: task.agentId,
        status: task.status,
        summary: task.summary.slice(0, 1000),
        stepCount: Math.min(50, task.steps.length),
        completedStepCount: Math.min(task.steps.length, completedCount),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: task.title.slice(0, 200) || 'Task',
        agentId: task.agentId,
        status: task.status,
        summary: task.summary.slice(0, 1000),
        stepCount: Math.min(50, task.steps.length),
        completedStepCount: Math.min(task.steps.length, completedCount),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function listCloudTasks(uid: string): Promise<AgentTaskPlan[]> {
  const path = `users/${uid}/tasks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'tasks'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const total = Number(data.stepCount || 0);
      const done = Number(data.completedStepCount || 0);
      return {
        id: d.id,
        conversationId: String(data.conversationId || ''),
        title: String(data.title || ''),
        agentId: data.agentId || 'orchestrator',
        status: data.status || 'completed',
        summary: String(data.summary || ''),
        steps: Array.from({ length: total }, (_, idx) => ({
          id: `step-${idx + 1}`,
          title: `Step ${idx + 1}`,
          agentId: data.agentId || 'orchestrator',
          status: idx < done ? 'completed' : data.status === 'failed' ? 'failed' : 'pending',
          verified: idx < done,
        })),
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
