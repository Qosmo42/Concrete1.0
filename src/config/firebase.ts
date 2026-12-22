import { getApps, getApp, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyBL0YJSn0-HKqP_TA1kLbPLnGzsvVJfRhc",
  authDomain: "bus-ticket-45121.firebaseapp.com",
  projectId: "bus-ticket-45121",
  storageBucket: "bus-ticket-45121.firebasestorage.app",
  messagingSenderId: "761146376444",
  appId: "1:761146376444:web:69f2b2b4a7b2fd678bd779",
  measurementId: "G-X9GWFPRE6S"
};

// Initialize Firebase
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);