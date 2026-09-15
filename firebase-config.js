// firebase-config.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.9.1/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/11.9.1/firebase-analytics.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/11.9.1/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyAoi2JfMb8tsZtY0WGLJQQaCUs7Xa23dV0",
  authDomain: "panel-9a88f.firebaseapp.com",
  databaseURL: "https://panel-9a88f-default-rtdb.firebaseio.com",
  projectId: "panel-9a88f",
  storageBucket: "panel-9a88f.firebasestorage.app",
  messagingSenderId: "53541321993",
  appId: "1:53541321993:web:64034392bd5a9f159927d8",
  measurementId: "G-SL96XYE0KE"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
const db = getDatabase(app);

// Export the initialized services
export { app, analytics, db };