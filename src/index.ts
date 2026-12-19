import { FitnessProApp } from './app.ts';

document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('app');
  if (!root) return;
  const app = new FitnessProApp(root);
  void app.start();
});
