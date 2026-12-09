import { redirect } from 'next/navigation';

// The dashboard and the settings page became one page: Your brief.
export default function Dashboard() {
  redirect('/preferences');
}
