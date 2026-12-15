// Bundled into public/firebase-auth.js with `npm run build:auth`
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, onIdTokenChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signInWithPopup, GoogleAuthProvider, signOut } from 'firebase/auth';
export function start(config, onUser) {
  const auth = getAuth(initializeApp(config));
  if (config.emulator) connectAuthEmulator(auth, config.emulator, { disableWarnings: true });
  onIdTokenChanged(auth, u => onUser(u ? { email: u.email, verified: u.emailVerified } : null));
  return {
    token: force => auth.currentUser?.getIdToken(force),
    signUp: async (email, pw) => { const { user } = await createUserWithEmailAndPassword(auth, email, pw); await sendEmailVerification(user); },
    signIn: (email, pw) => signInWithEmailAndPassword(auth, email, pw),
    google: () => signInWithPopup(auth, new GoogleAuthProvider()),
    reset: email => sendPasswordResetEmail(auth, email),
    resend: () => sendEmailVerification(auth.currentUser),
    refresh: async () => { await auth.currentUser.reload(); await auth.currentUser.getIdToken(true); return auth.currentUser.emailVerified; },
    signOut: () => signOut(auth),
  };
}
