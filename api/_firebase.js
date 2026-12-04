import { initializeApp, getApps } from "firebase/app";
import { getDatabase, ref, get, set, update } from "firebase/database";

const firebaseConfig = {
  apiKey: "AIzaSyB-XOl5CdJnC6WwkcX-HBkBTElw_YhC03M",
  authDomain: "adpro-bot.firebaseapp.com",
  databaseURL: "https://adpro-bot-default-rtdb.firebaseio.com",
  projectId: "adpro-bot",
  storageBucket: "adpro-bot.firebasestorage.app",
  messagingSenderId: "41854671740",
  appId: "1:41854671740:web:0b04658c3e80a55beaa2f9",
  measurementId: "G-JPKV9WY9XB"
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const db = getDatabase(app);

export async function readPath(path, fallback = null) {
  const snap = await get(ref(db, path));
  return snap.exists() ? snap.val() : fallback;
}

export async function writePath(path, data) {
  await set(ref(db, path), data);
}

export async function updatePath(path, patch) {
  await update(ref(db, path), patch);
}
