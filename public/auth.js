import { postJson, requestJson } from './api.js';

export function initializeAuth(onUserChange) {
  const title = document.querySelector('#account-title');
  const form = document.querySelector('#auth-form');
  const fields = document.querySelector('#auth-fields');
  const passwordInput = document.querySelector('#account-password');
  const passwordHelp = document.querySelector('#password-help');
  const submitButton = document.querySelector('#auth-submit');
  const modeButton = document.querySelector('#auth-mode');
  const account = document.querySelector('#signed-in');
  const accountEmail = document.querySelector('#signed-in-email');
  const signOut = document.querySelector('#sign-out');
  const feedback = document.querySelector('#auth-feedback');

  let mode = 'login';

  function showFeedback(message, isError = false) {
    feedback.textContent = message;
    feedback.dataset.error = String(isError);
  }

  function setMode(nextMode) {
    mode = nextMode;
    const registering = mode === 'register';

    title.textContent = registering ? 'Criar conta' : 'Entrar';
    submitButton.textContent = title.textContent;
    modeButton.textContent = registering ? 'Já tenho conta' : 'Criar conta';
    passwordInput.autocomplete = registering ? 'new-password' : 'current-password';
    passwordHelp.hidden = !registering;
  }

  function showUser(user) {
    form.hidden = Boolean(user);
    account.hidden = !user;
    accountEmail.textContent = user?.email ?? '';

    if (user) {
      title.textContent = 'Sua conta';
    } else {
      setMode('login');
    }

    onUserChange(user);
  }

  modeButton.addEventListener('click', () => {
    passwordInput.value = '';
    setMode(mode === 'login' ? 'register' : 'login');
    showFeedback('');
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const credentials = Object.fromEntries(new FormData(form));

    fields.disabled = true;
    showFeedback(mode === 'register' ? 'Criando conta…' : 'Entrando…');

    try {
      const { user } = await postJson('/api/auth/' + mode, credentials);
      form.reset();
      showUser(user);
      signOut.focus();
      showFeedback('Você entrou na sua conta.');
    } catch (error) {
      showFeedback(error.message, true);
    } finally {
      fields.disabled = false;
    }
  });

  signOut.addEventListener('click', async () => {
    signOut.disabled = true;
    showFeedback('Saindo…');

    try {
      await postJson('/api/auth/logout', {});
      showUser(null);
      document.querySelector('#account-email').focus();
      showFeedback('Você saiu da sua conta.');
    } catch (error) {
      showFeedback(error.message, true);
    } finally {
      signOut.disabled = false;
    }
  });

  requestJson('/api/auth/me')
    .then(({ user }) => showUser(user))
    .catch(() => {
      showFeedback('Não foi possível verificar a sessão. Entre para continuar.', true);
    })
    .finally(() => {
      fields.disabled = false;
    });

  return showUser;
}
