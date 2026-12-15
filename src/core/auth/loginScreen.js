/**
 * Écran de connexion affiché par-dessus l'application tant que
 * personne n'est connecté dans cet onglet.
 */

import { authenticate, currentUser, endSession, isLoginConfigured, startSession } from './session.js';

const NOT_CONFIGURED =
  'Connexion impossible : aucun mot de passe n’est configuré sur ce poste (VITE_LOGIN_PASSWORD dans .env.local).';

const screen = document.getElementById('login');
const form = document.getElementById('login-form');
const userField = document.getElementById('login-user');
const passwordField = document.getElementById('login-password');
const errorBox = document.getElementById('login-error');
const userBadge = document.getElementById('current-user');
const logoutButton = document.getElementById('btn-logout');

function showApp(user) {
  document.body.classList.remove('is-locked');
  screen.hidden = true;
  userBadge.textContent = user;
}

function showLogin() {
  document.body.classList.add('is-locked');
  screen.hidden = false;
  userBadge.textContent = '';
  form.reset();
  errorBox.hidden = true;
  userField.focus();
}

// Les raccourcis clavier de l'application (L, M, P…) écoutent sur window :
// on empêche les frappes dans le formulaire de remonter jusque-là.
screen.addEventListener('keydown', (event) => event.stopPropagation());
screen.addEventListener('keyup', (event) => event.stopPropagation());

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const user = authenticate(userField.value, passwordField.value);
  if (!user) {
    errorBox.textContent = isLoginConfigured()
      ? 'Utilisateur ou mot de passe invalide.'
      : NOT_CONFIGURED;
    errorBox.hidden = false;
    passwordField.value = '';
    passwordField.focus();
    return;
  }
  startSession(user);
  showApp(user);
});

logoutButton.addEventListener('click', () => {
  endSession();
  showLogin();
});

const user = currentUser();
if (user) showApp(user);
else showLogin();
