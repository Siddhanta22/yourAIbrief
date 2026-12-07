'use client';

import { useRouter } from 'next/navigation';
import { CheckCircle, Mail, ArrowRight } from 'lucide-react';

export default function SubscribedPage() {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 text-center">
        <div className="mb-6">
          <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-gray-900 mb-2">
            One last step: confirm your email
          </h1>
          <p className="text-gray-600">
            We've sent you a confirmation email. Click the link in it to confirm your subscription.
            Your first newsletter goes out at the time you chose, once you've confirmed.
          </p>
        </div>
        
        <div className="space-y-4">
          <div className="flex items-center justify-center text-blue-600 mb-4">
            <Mail className="w-5 h-5 mr-2" />
            <span className="text-sm">The link expires in 15 minutes. Check your spam folder if it isn't there.</span>
          </div>
          
          <button
            onClick={() => router.push('/')}
            className="w-full bg-blue-600 text-white px-6 py-3 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center justify-center"
          >
            Continue to Homepage
            <ArrowRight className="w-4 h-4 ml-2" />
          </button>

        </div>
      </div>
    </div>
  );
}