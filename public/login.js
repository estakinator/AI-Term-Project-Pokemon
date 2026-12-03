import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
    createUserWithEmailAndPassword,
    getAuth,
    signInWithEmailAndPassword
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { firebaseConfig } from './firebase-config.js';

const form = document.querySelector('#auth-form');
const emailInput = document.querySelector('#email');
const passwordInput = document.querySelector('#password');
const message = document.querySelector('#auth-message');
const submitButton = document.querySelector('#submit-button');
const modeToggle = document.querySelector('#mode-toggle');
const title = document.querySelector('#form-title');
const description = document.querySelector('#form-description');
const modePrompt = document.querySelector('#mode-prompt');

let isCreatingAccount = true;
let auth = null;
const configIsReady = Object.values(firebaseConfig).every(value => value && !value.startsWith('YOUR_'));

if (configIsReady) {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
} else {
    setMessage('Add your Firebase web app settings to firebase-config.js to enable accounts.', 'info');
}

function setMessage(text, type = 'error') {
    message.textContent = text;
    message.dataset.type = type;
}

function showFirebaseError(error) {
    const messages = {
        'auth/email-already-in-use': 'An account already uses this email. Try signing in instead.',
        'auth/invalid-email': 'Enter a valid email address.',
        'auth/weak-password': 'Choose a stronger password with at least 6 characters.',
        'auth/invalid-credential': 'That email and password combination was not recognized.',
        'auth/user-not-found': 'No account was found for that email. Create an account first.',
        'auth/wrong-password': 'That email and password combination was not recognized.',
        'auth/too-many-requests': 'Too many attempts. Please wait a little and try again.',
        'auth/network-request-failed': 'Could not connect. Check your internet connection and try again.',
        'auth/operation-not-allowed': 'Email and password sign-in is disabled in your Firebase Authentication settings.'
    };
    return messages[error.code] || 'Something went wrong. Check your Firebase setup and try again.';
}

modeToggle.addEventListener('click', () => {
    isCreatingAccount = !isCreatingAccount;
    title.textContent = isCreatingAccount ? 'Join the party.' : 'Welcome back.';
    description.textContent = isCreatingAccount
        ? 'Create an account to get started. Your next favorite team is waiting.'
        : 'Sign in and get back to building your dream team.';
    submitButton.innerHTML = isCreatingAccount ? 'Create account <span>↗</span>' : 'Sign in <span>↗</span>';
    passwordInput.autocomplete = isCreatingAccount ? 'new-password' : 'current-password';
    passwordInput.placeholder = isCreatingAccount ? 'At least 6 characters' : 'Your password';
    modePrompt.textContent = isCreatingAccount ? 'Already have an account?' : 'New to Poke Team Builder?';
    modeToggle.textContent = isCreatingAccount ? 'Sign in' : 'Create account';
    setMessage(configIsReady ? '' : 'Add your Firebase web app settings to firebase-config.js to enable accounts.', configIsReady ? '' : 'info');
});

form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!auth) {
        setMessage('Add your Firebase web app settings to firebase-config.js before creating an account.', 'info');
        return;
    }

    submitButton.disabled = true;
    submitButton.textContent = isCreatingAccount ? 'Creating account…' : 'Signing in…';
    setMessage('');
    try {
        if (isCreatingAccount) {
            await createUserWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
        } else {
            await signInWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
        }
        window.location.href = 'index.html';
    } catch (error) {
        setMessage(showFirebaseError(error));
    } finally {
        submitButton.disabled = false;
        submitButton.innerHTML = isCreatingAccount ? 'Create account <span>↗</span>' : 'Sign in <span>↗</span>';
    }
});
