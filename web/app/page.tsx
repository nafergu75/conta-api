import { redirect } from 'next/navigation';

// SOB-11: la raiz no tiene landing publica; se entra directamente al login.
export default function Home() {
  redirect('/login');
}
