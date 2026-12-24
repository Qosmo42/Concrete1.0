import React, { useState, useEffect } from 'react';
import { Activity } from 'lucide-react';

import { supabase } from '../integrations/supabase/client';
import { loginSchema } from '../lib/validations';
import { getMyCrmAccess } from '../services/roles';

import BackgroundDecor from './login/BackgroundDecor';
import BrandHeader from './login/BrandHeader';
import HealthcareHero from './login/HealthcareHero';
import HeroVisual from './login/HeroVisual';
import HealthcareStats from './login/HealthcareStats';
import TrustIndicators from './login/TrustIndicators';
import SecureLoginCard from './login/SecureLoginCard';
import LoginFooter from './login/LoginFooter';
import './login/login.css';

interface AdminLoginProps {
  onLoginSuccess: () => void;
  onBack: () => void;
}

/*
 * Admin portal login.
 *
 * Presentation lives in ./login/* (BrandHeader, HealthcareHero, HealthcareStats,
 * TrustIndicators, SecureLoginCard, LoginForm, ...). Everything below the component
 * signature up to the loading screen (session check, signInWithPassword, CRM role and
 * active-account gate, error mapping) is the original authentication logic, unchanged.
 */

const AdminLogin: React.FC<AdminLoginProps> = ({
  onLoginSuccess,
  onBack,
}) => {
  const [isLoading, setIsLoading] = useState(false);

  const [showPassword, setShowPassword] =
    useState(false);

  const [loginData, setLoginData] = useState({
    email: '',
    password: '',
  });

  const [error, setError] =
    useState<string | null>(null);

  const [checkingSession, setCheckingSession] =
    useState(true);

  const [isFocused, setIsFocused] = useState<
    'email' | 'password' | null
  >(null);

  /* ------------------------------------------------------------------------ */
  /* Check existing session                                                   */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    let mounted = true;

    const checkExistingSession = async () => {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) {
          console.error(
            'Supabase session check error:',
            sessionError,
          );

          return;
        }

        /*
         * There is no existing authenticated session.
         *
         * IMPORTANT:
         * Do not call refreshSession() here.
         * Do not call getMyCrmAccess() without a session.
         */
        if (!session?.user) {
          return;
        }

        try {
          const access = await getMyCrmAccess(
            session.user.id,
          );

          if (!mounted) {
            return;
          }

          const hasRole =
            Array.isArray(access.roles) &&
            access.roles.length > 0;

          const isActive =
            access.isActive !== false;

          if (hasRole && isActive) {
            console.log(
              'Existing CRM session is valid.',
            );

            onLoginSuccess();
          }
        } catch (accessError) {
          console.error(
            'Existing CRM access check failed:',
            accessError,
          );
        }
      } catch (err) {
        console.error(
          'Session initialization error:',
          err,
        );
      } finally {
        if (mounted) {
          setCheckingSession(false);
        }
      }
    };

    void checkExistingSession();

    /*
     * We intentionally do not perform CRM access checking from
     * onAuthStateChange.
     *
     * The login handler performs the access check after
     * signInWithPassword() has returned its authenticated session.
     */

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (event) => {
        console.log(
          'Supabase auth event:',
          event,
        );
      },
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [onLoginSuccess]);

  /* ------------------------------------------------------------------------ */
  /* Login                                                                     */
  /* ------------------------------------------------------------------------ */

  const handleLogin = async (
    e: React.FormEvent,
  ) => {
    e.preventDefault();

    if (isLoading) {
      return;
    }

    setError(null);
    setIsLoading(true);

    try {
      /* -------------------------------------------------------------------- */
      /* Validate form                                                        */
      /* -------------------------------------------------------------------- */

      const validation =
        loginSchema.safeParse(loginData);

      if (!validation.success) {
        const firstError =
          validation.error?.errors?.[0]?.message;

        setError(
          firstError ||
            'Invalid email or password.',
        );

        setIsLoading(false);
        return;
      }

      /* -------------------------------------------------------------------- */
      /* Supabase login                                                        */
      /* -------------------------------------------------------------------- */

      const {
        data: signInData,
        error: signInError,
      } = await supabase.auth.signInWithPassword({
        email: loginData.email.trim(),
        password: loginData.password,
      });

      if (signInError) {
        throw signInError;
      }

      /*
       * signInWithPassword() must return both the user
       * and an authenticated session.
       */

      if (
        !signInData?.user ||
        !signInData?.session
      ) {
        throw new Error(
          'Login succeeded, but Supabase did not return an authenticated session. Please try again.',
        );
      }

      const userId = signInData.user.id;

      console.log(
        'Supabase authentication successful:',
        userId,
      );

      console.log(
        'Supabase session received:',
        Boolean(signInData.session),
      );

      /* -------------------------------------------------------------------- */
      /* CRM access                                                           */
      /* -------------------------------------------------------------------- */

      const access =
        await getMyCrmAccess(userId);

      console.log(
        'CRM access result:',
        access,
      );

      const hasRole =
        Array.isArray(access.roles) &&
        access.roles.length > 0;

      const isActive =
        access.isActive !== false;

      /* -------------------------------------------------------------------- */
      /* No CRM role                                                          */
      /* -------------------------------------------------------------------- */

      if (!hasRole) {
        await supabase.auth.signOut();

        setError(
          'This account has no active CRM role. Ask the Super Admin to assign a role.',
        );

        setIsLoading(false);
        return;
      }

      /* -------------------------------------------------------------------- */
      /* Inactive CRM account                                                 */
      /* -------------------------------------------------------------------- */

      if (!isActive) {
        await supabase.auth.signOut();

        setError(
          'This CRM account is inactive. Ask the Super Admin to activate your account.',
        );

        setIsLoading(false);
        return;
      }

      /* -------------------------------------------------------------------- */
      /* Successful CRM login                                                 */
      /* -------------------------------------------------------------------- */

      console.log(
        'CRM authentication successful.',
      );

      console.log(
        'CRM roles:',
        access.roles.map(
          (role) => role.key,
        ),
      );

      console.log(
        'CRM permissions:',
        access.permissions,
      );

      onLoginSuccess();
    } catch (err: unknown) {
      console.error(
        'Admin login error:',
        err,
      );

      let message =
        'Failed to login. Please check your credentials.';

      if (err instanceof Error) {
        message = err.message;
      } else if (
        typeof err === 'object' &&
        err !== null &&
        'message' in err
      ) {
        message = String(
          (err as { message?: unknown })
            .message || message,
        );
      }

      const normalizedMessage =
        message.toLowerCase();

      if (
        normalizedMessage.includes(
          'invalid login credentials',
        )
      ) {
        message =
          'Invalid email or password.';
      } else if (
        normalizedMessage.includes(
          'email not confirmed',
        )
      ) {
        message =
          'Your email address has not been confirmed. Please confirm your email before signing in.';
      } else if (
        normalizedMessage.includes(
          'auth session missing',
        )
      ) {
        message =
          'The login session could not be established. Please try signing in again.';
      }

      setError(message);
      setIsLoading(false);
    }
  };


  /* ------------------------------------------------------------------------ */
  /* Loading screen                                                            */
  /* ------------------------------------------------------------------------ */

  if (checkingSession) {
    return (
      <div className="wl-loading" role="status" aria-live="polite">
        <div>
          <Activity size={28} color="#20d6c5" className="wl-spin" aria-hidden="true" />
          <p>Verifying session...</p>
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* Main UI                                                                   */
  /* ------------------------------------------------------------------------ */

  return (
    <div className="wl-root">
      <div className="wl-left">
        <BackgroundDecor />
        <HeroVisual />
        <BrandHeader />
        <div className="wl-left-body">
          <HealthcareHero />
          <HealthcareStats />
          <TrustIndicators />
        </div>
      </div>

      <SecureLoginCard
        email={loginData.email}
        password={loginData.password}
        onEmailChange={(email) => setLoginData((d) => ({ ...d, email }))}
        onPasswordChange={(password) => setLoginData((d) => ({ ...d, password }))}
        onSubmit={handleLogin}
        isLoading={isLoading}
        error={error}
        showPassword={showPassword}
        onTogglePassword={() => setShowPassword((v) => !v)}
        focusedField={isFocused}
        onFocusField={setIsFocused}
      />
      <LoginFooter />
    </div>
  );
};

export default AdminLogin;
