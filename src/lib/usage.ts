import { 
  collection, 
  query, 
  where, 
  getDocs, 
  addDoc, 
  updateDoc, 
  doc, 
  limit,
  setDoc
} from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import { db, auth } from '../firebase';
import { UsageInfo } from '../types';

const ANON_ID_KEY = 'hl7_explorer_anon_id';

export function getAnonId(): string {
  let id = localStorage.getItem(ANON_ID_KEY);
  if (!id) {
    id = uuidv4();
    localStorage.setItem(ANON_ID_KEY, id);
  }
  return id;
}

export async function getUsage(): Promise<UsageInfo> {
  const today = new Date().toISOString().split('T')[0];
  const user = auth.currentUser;
  const anonId = getAnonId();
  
  const limitValue = user ? 50 : 10;
  
  const q = user 
    ? query(collection(db, 'usage_logs'), where('userId', '==', user.uid), where('date', '==', today), limit(1))
    : query(collection(db, 'usage_logs'), where('anonId', '==', anonId), where('date', '==', today), limit(1));
    
  const snapshot = await getDocs(q);
  
  if (snapshot.empty) {
    return { count: 0, limit: limitValue, remaining: limitValue, allowed: true };
  }
  
  const data = snapshot.docs[0].data();
  const count = data.count || 0;
  
  return {
    count,
    limit: limitValue,
    remaining: Math.max(0, limitValue - count),
    allowed: count < limitValue
  };
}

export async function incrementUsage(): Promise<void> {
  const today = new Date().toISOString().split('T')[0];
  const user = auth.currentUser;
  const anonId = getAnonId();
  
  const q = user 
    ? query(collection(db, 'usage_logs'), where('userId', '==', user.uid), where('date', '==', today), limit(1))
    : query(collection(db, 'usage_logs'), where('anonId', '==', anonId), where('date', '==', today), limit(1));
    
  const snapshot = await getDocs(q);
  
  if (snapshot.empty) {
    await addDoc(collection(db, 'usage_logs'), {
      userId: user?.uid || null,
      anonId: user ? null : anonId,
      date: today,
      count: 1
    });
  } else {
    const logDoc = snapshot.docs[0];
    await updateDoc(doc(db, 'usage_logs', logDoc.id), {
      count: (logDoc.data().count || 0) + 1
    });
  }
}
