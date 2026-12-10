import { signInWithPopup } from 'firebase/auth';
import { AuthUser } from '../types/civicqueue';
import { apiFetch } from './api';
import { firebaseAuth, googleProvider, isFirebaseConfigured } from './firebase';

export async function signInWithGoogle(
  actorType: 'citizen' | 'staff',
  portal?: 'admin' | 'staff'
): Promise<AuthUser> {
  if (!isFirebaseConfigured || !firebaseAuth) {
    throw new Error('Google sign-in is not configured for this application.');
  }

  const credential = await signInWithPopup(firebaseAuth, googleProvider);
  const idToken = await credential.user.getIdToken();
  const result = await apiFetch<{ user: AuthUser }>('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ idToken, actorType, portal }),
  });
  return result.user;
}
