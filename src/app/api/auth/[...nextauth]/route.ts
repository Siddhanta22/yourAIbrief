import NextAuth from 'next-auth';
import { authOptions } from '@/core/authOptions';
 
const handler = NextAuth(authOptions);
export { handler as GET, handler as POST }; 