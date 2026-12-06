import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const app = initializeApp({
  projectId: 'alphacentauric-tracker-2026',
  appId: '1:59727558697:web:943c26c4d22371bd160438',
  storageBucket: 'alphacentauric-tracker-2026.firebasestorage.app',
  apiKey: 'AIzaSyDdRxwg_GZwibsxoC8GswhIjDKx21KCJZg',
  authDomain: 'alphacentauric-tracker-2026.firebaseapp.com',
  messagingSenderId: '59727558697',
});
export const auth = getAuth(app);
export const db = getFirestore(app);
