import type { TodiApi } from '../preload/api';

declare global {
  interface Window { todi: TodiApi }
}

const form = document.getElementById('signin') as HTMLFormElement;
const email = document.getElementById('email') as HTMLInputElement;
const password = document.getElementById('password') as HTMLInputElement;
const error = document.getElementById('error') as HTMLElement;
const submit = document.getElementById('submit') as HTMLButtonElement;

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  submit.disabled = true;
  error.textContent = '';
  const res = await window.todi.signIn(email.value, password.value);
  submit.disabled = false;
  if (!res.ok) {
    error.textContent = res.message;
    password.value = '';
    password.focus();
  }
});
email.focus();
