export interface UserProfile {
  id?: string;
  name: string;
  email?: string;
  avatarUrl?: string;
  role?: string;
  customInstructions?: string;
  plan?: string;
  isGuest: boolean;
}

const DEFAULT_PROFILE: UserProfile = {
  name: 'T.boy',
  role: 'Developer',
  customInstructions: 'Provide clear, practical, and production-quality solutions.',
  isGuest: true,
};

export function getUserProfile(): UserProfile {
  if (typeof window === 'undefined') return DEFAULT_PROFILE;
  try {
    const saved = localStorage.getItem('aether_user_profile');
    if (saved) {
      return JSON.parse(saved);
    }
  } catch {
    // Ignore parse error
  }
  return DEFAULT_PROFILE;
}

export function saveUserProfile(profile: UserProfile): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('aether_user_profile', JSON.stringify(profile));
  } catch {
    // Ignore storage error
  }
}
