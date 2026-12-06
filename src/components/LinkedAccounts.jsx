import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, reload, GoogleAuthProvider, linkWithPopup, linkWithPhoneNumber, RecaptchaVerifier } from 'firebase/auth';
import { auth } from '../lib/cloud.js';

const hasProvider = (user, providerId) => user?.providerData?.some((provider) => provider.providerId === providerId) ?? false;

export default function LinkedAccounts() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleLinked, setGoogleLinked] = useState(() => hasProvider(auth.currentUser, 'google.com'));
  const [phoneLinked, setPhoneLinked] = useState(() => hasProvider(auth.currentUser, 'phone'));
  const verifier = useRef(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setGoogleLinked(hasProvider(user, 'google.com'));
      setPhoneLinked(hasProvider(user, 'phone'));
    });
    return () => {
      unsubscribe();
      verifier.current?.clear();
    };
  }, []);

  const run = async (action) => {
    setMessage('');
    setBusy(true);
    try {
      await action();
    } catch (error) {
      if (error.code === 'auth/credential-already-in-use') {
        setMessage('This Google account belongs to a different Firebase account. Choose alphacentauric.ai@gmail.com, which is already linked to this Alpha workspace. No workspace data was changed.');
      } else if (error.code === 'auth/provider-already-linked') {
        await reload(auth.currentUser);
        setGoogleLinked(hasProvider(auth.currentUser, 'google.com'));
        setMessage('Google sign-in is already linked to this Alpha account.');
      } else if (error.code === 'auth/popup-closed-by-user') {
        setMessage('Google account linking was cancelled. No changes were made.');
      } else {
        setMessage(`Could not link account: ${error.code || 'check Firebase configuration'}.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const linkGoogle = () => run(async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await linkWithPopup(auth.currentUser, provider);
    setGoogleLinked(hasProvider(result.user, 'google.com'));
    setMessage('Google sign-in is linked to this Alpha account.');
  });

  const sendPhoneCode = () => run(async () => {
    if (!verifier.current) verifier.current = new RecaptchaVerifier(auth, 'link-recaptcha', { size: 'invisible' });
    setConfirmation(await linkWithPhoneNumber(auth.currentUser, phone, verifier.current));
    setMessage('Verification code sent.');
  });

  const confirmPhoneCode = () => run(async () => {
    await confirmation.confirm(code);
    await reload(auth.currentUser);
    setPhoneLinked(hasProvider(auth.currentUser, 'phone'));
    setConfirmation(null);
    setCode('');
    setMessage('Phone sign-in is linked to this Alpha account.');
  });

  return (
    <div className="card" style={{ padding: 20, marginBottom: 20 }}>
      <h3>Sign-in methods</h3>
      <p>Google sign-in is separate from the Gmail &amp; Calendar connection above.</p>
      {googleLinked ? (
        <p role="status">Google sign-in is already linked to {auth.currentUser?.email || 'this Alpha account'}.</p>
      ) : (
        <button className="btn" disabled={busy} onClick={linkGoogle}>
          {busy ? 'Connecting…' : 'Link Google account'}
        </button>
      )}

      {phoneLinked ? (
        <p role="status" style={{ marginTop: 20 }}>Phone sign-in is linked to {auth.currentUser?.phoneNumber || 'this Alpha account'}.</p>
      ) : (
        <>
          <label className="label" style={{ marginTop: 20 }}>Phone number with country code</label>
          <input className="input" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+91" />
          <div id="link-recaptcha" />
          <button className="btn" style={{ marginTop: 10 }} disabled={busy || !phone} onClick={sendPhoneCode}>
            Send verification code
          </button>
          {confirmation && <>
            <label className="label" style={{ marginTop: 15 }}>Verification code</label>
            <input className="input" value={code} onChange={(event) => setCode(event.target.value)} autoComplete="one-time-code" />
            <button className="btn" style={{ marginTop: 10 }} disabled={busy || !code} onClick={confirmPhoneCode}>
              Link phone number
            </button>
          </>}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
