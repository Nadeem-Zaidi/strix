import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import {
    GoogleAuthProvider,
    RecaptchaVerifier,
    linkWithPhoneNumber,
    onAuthStateChanged,
    signInWithPopup,
    signInWithRedirect,
    type ConfirmationResult,
    type User as FirebaseUser,
} from 'firebase/auth';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, LoaderCircle, LogOut, ShieldCheck, Smartphone } from 'lucide-react';
import type { AppDispatch } from '@/app/store';
import { auth, db } from '@/shared/lib/firebase';
import { takeAfterLogin } from '@/shared/lib/workspace';
import { OwlMark } from '@/shared/ui/owl_icon';
import { OwlLoader } from '@/shared/ui/owl_loader';
import { authStart, authSuccess } from '@/features/auth/state/auth_slice';
import { Firebase_Storage } from '@/features/auth/api/profile_store';
import { signOutAndReset } from '@/features/auth/api/session';
import { User } from '@/features/auth/model/user';
import { toE164 } from '@/features/auth/lib/phone';

// Sign-in: Google, then (first time only) a verified phone number by OTP.
// The server enforces both on every request (see authentication_middleware.ts);
// this page just walks the user through them.
//
//   loading → google → phone → code → app
//
// A user who is already signed in with a verified phone goes straight to the app.

type Step = 'loading' | 'google' | 'phone' | 'code' | 'finishing';

const CODE_LENGTH = 6;
const RESEND_AFTER_S = 30;

// Firebase's error codes, in plain words. Unknown codes get a generic line.
const ERRORS: Record<string, string> = {
    'auth/popup-blocked': 'Your browser blocked the Google window. Redirecting instead…',
    'auth/network-request-failed': 'No connection. Check your internet and try again.',
    'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
    'auth/user-disabled': 'This account has been disabled.',
    'auth/provider-already-linked': 'This account already has a verified phone number. Please refresh the page.',
    'auth/credential-already-in-use': 'This phone number is already used by another account.',
    'auth/account-exists-with-different-credential': 'This phone number is already used by another account.',
    'auth/invalid-phone-number': "That phone number doesn't look right.",
    'auth/missing-phone-number': 'Please enter your phone number.',
    'auth/quota-exceeded': 'Too many codes sent today. Please try again later.',
    'auth/captcha-check-failed': 'The security check failed. Please try again.',
    'auth/invalid-verification-code': "That code isn't right. Check the SMS and try again.",
    'auth/code-expired': 'That code has expired. Send a new one.',
    'auth/operation-not-allowed': "This sign-in method isn't turned on for this app.",
};
const message = (err: unknown, fallback: string) => {
    const code = (err as { code?: string } | null)?.code;
    return (code && ERRORS[code]) || fallback;
};
// Closing the Google window isn't an error worth showing.
const QUIET = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled']);

const GoogleIcon = () => (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.7 1.22 9.19 3.6l6.86-6.86C35.64 2.68 30.2 0 24 0 14.6 0 6.36 5.48 2.5 13.44l7.98 6.2C12.56 13.36 17.78 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.5 24.5c0-1.7-.15-3.34-.44-4.9H24v9.28h12.68c-.55 2.96-2.24 5.48-4.78 7.18l7.36 5.72C43.84 37.24 46.5 31.36 46.5 24.5z" />
        <path fill="#FBBC05" d="M10.48 28.64A14.5 14.5 0 019.5 24c0-1.61.28-3.17.78-4.64l-7.98-6.2A24.04 24.04 0 000 24c0 3.86.92 7.5 2.5 10.56l7.98-6.2z" />
        <path fill="#34A853" d="M24 48c6.2 0 11.64-2.05 15.52-5.58l-7.36-5.72c-2.04 1.36-4.66 2.18-8.16 2.18-6.22 0-11.44-3.86-13.52-9.14l-7.98 6.2C6.36 42.52 14.6 48 24 48z" />
    </svg>
);

export const AuthMain = () => {
    const dispatch = useDispatch<AppDispatch>();
    const navigate = useNavigate();

    const [step, setStep] = useState<Step>('loading');
    const [user, setUser] = useState<FirebaseUser | null>(null);
    const [phone, setPhone] = useState('');
    const [sentTo, setSentTo] = useState('');
    const [code, setCode] = useState<string[]>(Array(CODE_LENGTH).fill(''));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [resendIn, setResendIn] = useState(0);

    const confirmation = useRef<ConfirmationResult | null>(null);
    const verifier = useRef<RecaptchaVerifier | null>(null);
    const codeRefs = useRef<(HTMLInputElement | null)[]>([]);
    // finishSetup runs once, however many auth events arrive.
    const finishing = useRef(false);

    const profiles = useRef(new Firebase_Storage<User>(db, 'users', User.fromMap)).current;

    // Profiles live at users/{uid}. Accounts created before that were saved
    // under a random id; copy such a profile to users/{uid} once (found by email).
    const loadProfile = async (uid: string, email: string | null): Promise<User | null> => {
        const own = await profiles.getById(uid);
        if (own) return own;
        if (!email) return null;
        const legacy = (await profiles.getByField('email', email)).find((u) => u.uid === uid || !u.uid);
        if (!legacy) return null;
        const migrated = new User(uid, legacy.phone, legacy.name, legacy.email, legacy.folder, uid, legacy.createdAt);
        await profiles.setOne(uid, migrated);
        return migrated;
    };

    // Phone verified: refresh the token (the server reads the phone from it),
    // create the profile if it's missing, and go to the app.
    const finishSetup = async (u: FirebaseUser) => {
        if (finishing.current) return;
        finishing.current = true;
        setStep('finishing');
        try {
            await u.getIdToken(true);
            const uid = u.uid.trim();
            if (!(await loadProfile(uid, u.email))) {
                await profiles.setOne(uid, new User(uid, u.phoneNumber ?? '', u.displayName ?? '', u.email ?? '', uid, uid));
            }
            navigate(takeAfterLogin() ?? '/chathome', { replace: true });
        } catch (err) {
            console.error("Couldn't finish signing in:", err);
            finishing.current = false;
            setError(message(err, "Couldn't load your account. Please try again."));
            setStep(u.phoneNumber ? 'google' : 'phone');
        }
    };

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (u) => {
            setUser(u);
            if (!u) {
                finishing.current = false;
                setStep('google');
                return;
            }
            dispatch(authStart());
            dispatch(authSuccess({
                user: { uid: u.uid, phoneNumber: u.phoneNumber, email: u.email, displayName: u.displayName },
                token: await u.getIdToken().catch(() => null),
            }));
            if (u.phoneNumber) await finishSetup(u);
            else setStep((s) => (s === 'code' ? s : 'phone'));
        });
        return () => {
            unsubscribe();
            verifier.current?.clear();
            verifier.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one listener for the page's lifetime
    }, []);

    // "Resend code" countdown.
    useEffect(() => {
        if (resendIn <= 0) return;
        const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
        return () => clearTimeout(t);
    }, [resendIn]);

    const signInWithGoogle = async () => {
        setError('');
        setBusy(true);
        const provider = new GoogleAuthProvider();
        // Always show the account chooser, so another Gmail account can be picked.
        provider.setCustomParameters({ prompt: 'select_account' });
        try {
            await signInWithPopup(auth, provider);
            // The auth listener takes it from here.
        } catch (err) {
            const code = (err as { code?: string }).code ?? '';
            if (code === 'auth/popup-blocked') {
                setError(ERRORS[code]);
                await signInWithRedirect(auth, provider);
                return;
            }
            if (!QUIET.has(code)) setError(message(err, "Couldn't sign in with Google. Please try again."));
        } finally {
            setBusy(false);
        }
    };

    // A fresh invisible reCAPTCHA for each send (a used or failed one can't be reused).
    const freshVerifier = () => {
        verifier.current?.clear();
        verifier.current = new RecaptchaVerifier(auth, 'recaptcha-container', { size: 'invisible' });
        return verifier.current;
    };

    const sendCode = async () => {
        const u = auth.currentUser;
        if (!u) return setStep('google');
        if (u.phoneNumber) return finishSetup(u);
        const number = toE164(phone);
        if (!number) return setError('Enter a valid mobile number, e.g. 98765 43210.');
        setError('');
        setBusy(true);
        try {
            confirmation.current = await linkWithPhoneNumber(u, number, freshVerifier());
            setSentTo(number);
            setCode(Array(CODE_LENGTH).fill(''));
            setResendIn(RESEND_AFTER_S);
            setStep('code');
            requestAnimationFrame(() => codeRefs.current[0]?.focus());
        } catch (err) {
            console.error("Couldn't send the code:", err);
            setError(message(err, "Couldn't send the code. Please try again."));
            verifier.current?.clear();
            verifier.current = null;
        } finally {
            setBusy(false);
        }
    };

    const verify = async (digits: string[]) => {
        const value = digits.join('');
        if (value.length !== CODE_LENGTH || busy) return;
        if (!confirmation.current) return setStep('phone');
        setError('');
        setBusy(true);
        try {
            await confirmation.current.confirm(value);
            const u = auth.currentUser;
            if (!u) throw new Error('You were signed out. Please sign in again.');
            await u.reload();
            await finishSetup(u);
        } catch (err) {
            setError(message(err, err instanceof Error && !('code' in err) ? err.message : "Couldn't verify the code. Please try again."));
            setCode(Array(CODE_LENGTH).fill(''));
            requestAnimationFrame(() => codeRefs.current[0]?.focus());
        } finally {
            setBusy(false);
        }
    };

    // Typing, SMS autofill (the whole code lands in one box) and paste all work.
    const fillCode = (from: number, text: string) => {
        const digits = text.replace(/\D/g, '').slice(0, CODE_LENGTH - from).split('');
        if (!digits.length) return;
        const next = [...code];
        digits.forEach((d, i) => { next[from + i] = d; });
        setCode(next);
        const last = Math.min(from + digits.length, CODE_LENGTH - 1);
        codeRefs.current[last]?.focus();
        if (next.every(Boolean)) void verify(next);
    };
    const onCodeChange = (i: number, value: string) => {
        if (!value) {
            const next = [...code];
            next[i] = '';
            setCode(next);
            return;
        }
        fillCode(i, value.length > 1 && code[i] ? value.replace(code[i], '') || value : value);
    };
    const onCodeKeyDown = (e: KeyboardEvent<HTMLInputElement>, i: number) => {
        if (e.key === 'Backspace' && !code[i] && i > 0) codeRefs.current[i - 1]?.focus();
        if (e.key === 'ArrowLeft' && i > 0) codeRefs.current[i - 1]?.focus();
        if (e.key === 'ArrowRight' && i < CODE_LENGTH - 1) codeRefs.current[i + 1]?.focus();
        if (e.key === 'Enter') void verify(code);
    };
    const onCodePaste = (e: ClipboardEvent<HTMLInputElement>, i: number) => {
        e.preventDefault();
        fillCode(i, e.clipboardData.getData('text'));
    };

    // Wrong Google account on the phone step: start over with another one.
    const switchAccount = async () => {
        setBusy(true);
        await signOutAndReset();
    };

    if (step === 'loading') return <OwlLoader />;

    return (
        <main className="auth">
            <div className="auth__glow" aria-hidden="true" />
            <section className="auth__card" aria-live="polite">
                <header className="auth__brand">
                    <span className="auth__logo"><OwlMark size={30} /></span>
                    <span className="auth__name">Owl</span>
                </header>

                {step !== 'google' && step !== 'finishing' && (
                    <ol className="auth__steps" aria-label="Sign-in steps">
                        <li className="is_done">Google account</li>
                        <li className="is_current">Verify phone</li>
                    </ol>
                )}

                {step === 'google' && (
                    <>
                        <h1 className="auth__title">Welcome to Owl</h1>
                        <p className="auth__sub">Your AI agents, on every channel. Sign in to continue.</p>
                        <button type="button" className="auth__google" onClick={signInWithGoogle} disabled={busy}>
                            {busy ? <LoaderCircle size={18} className="spin" /> : <GoogleIcon />}
                            <span>Continue with Google</span>
                        </button>
                        <p className="auth__note"><ShieldCheck size={14} /> New here? We'll also verify your phone number once, to keep your account safe.</p>
                    </>
                )}

                {step === 'phone' && (
                    <>
                        <h1 className="auth__title">Verify your phone</h1>
                        <p className="auth__sub">We'll text a 6-digit code to confirm it's you. You only do this once.</p>
                        <form className="auth__form" onSubmit={(e) => { e.preventDefault(); void sendCode(); }}>
                            <label className="auth__label" htmlFor="auth_phone">Mobile number</label>
                            <div className={`auth__phone ${error ? 'has_error' : ''}`}>
                                <span className="auth__cc"><Smartphone size={15} /> +91</span>
                                <input
                                    id="auth_phone"
                                    type="tel"
                                    inputMode="tel"
                                    autoComplete="tel-national"
                                    placeholder="98765 43210"
                                    value={phone}
                                    onChange={(e) => { setPhone(e.target.value); setError(''); }}
                                    autoFocus
                                />
                            </div>
                            <p className="auth__hint">Outside India? Type the full number with “+”.</p>
                            {error && <div className="auth__error" role="alert">{error}</div>}
                            <button type="submit" className="auth__primary" disabled={busy || !phone.trim()}>
                                {busy ? <><LoaderCircle size={16} className="spin" /> Sending…</> : 'Send code'}
                            </button>
                        </form>
                        {user?.email && (
                            <p className="auth__account">
                                Signed in as <strong>{user.email}</strong> ·{' '}
                                <button type="button" className="auth__link" onClick={switchAccount} disabled={busy}><LogOut size={13} /> Use another account</button>
                            </p>
                        )}
                    </>
                )}

                {step === 'code' && (
                    <>
                        <h1 className="auth__title">Enter the code</h1>
                        <p className="auth__sub">Sent to <strong>{sentTo}</strong>.</p>
                        <form className="auth__form" onSubmit={(e) => { e.preventDefault(); void verify(code); }}>
                            <div className={`auth__code ${error ? 'has_error' : ''}`} role="group" aria-label="6-digit code">
                                {code.map((d, i) => (
                                    <input
                                        key={i}
                                        ref={(el) => { codeRefs.current[i] = el; }}
                                        value={d}
                                        inputMode="numeric"
                                        autoComplete={i === 0 ? 'one-time-code' : 'off'}
                                        aria-label={`Digit ${i + 1}`}
                                        maxLength={CODE_LENGTH}
                                        disabled={busy}
                                        onChange={(e) => onCodeChange(i, e.target.value)}
                                        onKeyDown={(e) => onCodeKeyDown(e, i)}
                                        onPaste={(e) => onCodePaste(e, i)}
                                        onFocus={(e) => e.target.select()}
                                    />
                                ))}
                            </div>
                            {error && <div className="auth__error" role="alert">{error}</div>}
                            <button type="submit" className="auth__primary" disabled={busy || code.some((d) => !d)}>
                                {busy ? <><LoaderCircle size={16} className="spin" /> Verifying…</> : 'Verify'}
                            </button>
                        </form>
                        <div className="auth__row">
                            <button type="button" className="auth__link" onClick={() => { setStep('phone'); setError(''); }} disabled={busy}>
                                <ArrowLeft size={13} /> Change number
                            </button>
                            {resendIn > 0
                                ? <span className="auth__muted">Resend in 0:{String(resendIn).padStart(2, '0')}</span>
                                : <button type="button" className="auth__link" onClick={() => void sendCode()} disabled={busy}>Resend code</button>}
                        </div>
                    </>
                )}

                {step === 'finishing' && (
                    <div className="auth__finishing">
                        <LoaderCircle size={22} className="spin" />
                        <span>Signing you in…</span>
                    </div>
                )}
            </section>
            <p className="auth__footer">Protected by Google sign-in and phone verification.</p>
            {/* Always mounted: the invisible reCAPTCHA lives here for every send and resend. */}
            <div id="recaptcha-container" />
        </main>
    );
};
