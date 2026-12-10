import React from 'react';
import { isFirebaseConfigured } from '../services/firebase';
import { useLanguage } from '../contexts/LanguageContext';

interface GoogleSignInButtonProps {
  disabled?: boolean;
  onClick: () => void;
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  disabled = false,
  onClick,
}) => {
  const { t } = useLanguage();

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={disabled || !isFirebaseConfigured}
        onClick={onClick}
        className="flex w-full items-center justify-center gap-2.5 rounded-md border border-[#C7D6E8] bg-white px-4 py-2.5 text-sm font-semibold text-[#1A2639] transition-colors hover:bg-[#F3F6FA] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" transform="translate(0 4)" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.73 7.18l7.65 5.93c4.47-4.13 7.12-10.2 7.12-17.58Z" />
          <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.9 23.9 0 0 0 0 21.56l7.98-6.19Z" transform="translate(0 4)" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.65-5.93c-2.13 1.43-4.85 2.28-8.25 2.28-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" transform="translate(0 -4)" />
        </svg>
        {t('auth.googleSignIn')}
      </button>
      {!isFirebaseConfigured && (
        <p className="text-center text-xs text-[#705D53]">{t('auth.googleNotConfigured')}</p>
      )}
    </div>
  );
};
