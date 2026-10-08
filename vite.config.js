import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true }, // fixed port: it's registered as an allowed sign-in redirect in Supabase
});
